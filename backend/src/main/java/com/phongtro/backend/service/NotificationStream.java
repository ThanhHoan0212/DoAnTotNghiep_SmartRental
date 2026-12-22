package com.phongtro.backend.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class NotificationStream {
    public record Changed(UUID recipientId) {}

    private final ConcurrentHashMap<UUID, Set<SseEmitter>> connections = new ConcurrentHashMap<>();

    public SseEmitter subscribe(UUID recipientId) {
        // Limit connection lifetime so the client periodically authenticates again.
        SseEmitter emitter = new SseEmitter(300_000L);
        emitter.onCompletion(() -> remove(recipientId, emitter));
        emitter.onTimeout(() -> {
            remove(recipientId, emitter);
            emitter.complete();
        });
        emitter.onError(error -> remove(recipientId, emitter));
        connections.compute(recipientId, (id, current) -> {
            Set<SseEmitter> clients = current == null ? ConcurrentHashMap.newKeySet() : current;
            clients.add(emitter);
            return clients;
        });
        // Read a fresh snapshot after registration to cover changes during reconnect.
        send(recipientId, emitter, SseEmitter.event().data("ready"));
        return emitter;
    }

    @TransactionalEventListener
    public void afterCommit(Changed event) {
        connections.getOrDefault(event.recipientId(), Set.of()).forEach(emitter ->
                send(event.recipientId(), emitter, SseEmitter.event().data("changed")));
    }

    @Scheduled(fixedDelay = 15_000)
    public void heartbeat() {
        connections.forEach((id, clients) -> clients.forEach(emitter ->
                send(id, emitter, SseEmitter.event().comment("keep-alive"))));
    }

    private void send(UUID id, SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
        } catch (IOException | IllegalStateException disconnected) {
            remove(id, emitter);
        }
    }

    private void remove(UUID id, SseEmitter emitter) {
        connections.computeIfPresent(id, (key, clients) -> {
            clients.remove(emitter);
            return clients.isEmpty() ? null : clients;
        });
    }
}
