import java.net.URI;
import java.net.http.*;
import java.time.Duration;
public class CheckSmartCaTls {
    public static void main(String[] args) throws Exception {
        URI uri=URI.create(args.length==0?"https://rmgateway.vnptit.vn/sca/sp769":args[0]);
        if(!"https".equals(uri.getScheme()) || uri.getUserInfo()!=null) throw new IllegalArgumentException("HTTPS URL required");
        var client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build();
        try {
            var request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(12)).method("HEAD",HttpRequest.BodyPublishers.noBody()).build();
            var response=client.send(request,HttpResponse.BodyHandlers.discarding());
            System.out.println("Java HTTPS validation: VALID; HTTP "+response.statusCode()+"; authentication not tested");
        } catch(Exception error) {
            System.out.println("Java HTTPS validation: FAILED");
            for(Throwable cause=error;cause!=null;cause=cause.getCause()) System.out.println(cause.getClass().getSimpleName()+": "+cause.getMessage());
            System.exit(1);
        }
    }
}
