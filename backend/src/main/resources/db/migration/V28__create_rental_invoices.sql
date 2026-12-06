-- Migration V28: Tạo hệ thống Quản lý Hóa đơn & Thu tiền trọ định kỳ hàng tháng
-- Hỗ trợ tính tiền phòng, chỉ số điện nước, phí dịch vụ, thanh toán VNPAY & tiền mặt

CREATE TABLE IF NOT EXISTS rental_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_code VARCHAR(32) NOT NULL UNIQUE,
    contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES rooms(id),
    landlord_id UUID NOT NULL REFERENCES users(id),
    tenant_id UUID NOT NULL REFERENCES users(id),

    billing_month INT NOT NULL CHECK (billing_month BETWEEN 1 AND 12),
    billing_year INT NOT NULL CHECK (billing_year >= 2020),
    period_start_date DATE,
    period_end_date DATE,
    due_date DATE NOT NULL,

    -- 1. Tiền thuê phòng cơ bản
    room_rent_amount DOUBLE PRECISION NOT NULL DEFAULT 0,

    -- 2. Tiền điện
    electricity_old_index DOUBLE PRECISION,
    electricity_new_index DOUBLE PRECISION,
    electricity_usage DOUBLE PRECISION,
    electricity_unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
    electricity_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    electricity_meter_image_url TEXT,

    -- 3. Tiền nước
    water_calculation_type VARCHAR(32) NOT NULL DEFAULT 'BY_METER', -- BY_METER, PER_PERSON, FIXED_ROOM
    water_old_index DOUBLE PRECISION,
    water_new_index DOUBLE PRECISION,
    water_usage DOUBLE PRECISION,
    water_unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
    water_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    water_meter_image_url TEXT,

    -- 4. Dịch vụ & Phụ phí
    internet_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    garbage_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    parking_count INT NOT NULL DEFAULT 0,
    parking_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    service_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    other_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    other_description TEXT,

    -- 5. Giảm trừ / Khuyến mãi
    discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    discount_reason TEXT,

    -- 6. Tổng cộng
    total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,

    -- 7. Trạng thái & Thanh toán
    status VARCHAR(32) NOT NULL DEFAULT 'DRAFT', -- DRAFT, ISSUED, PAID, OVERDUE, CANCELLED
    payment_method VARCHAR(32),                  -- VNPAY, CASH, BANK_TRANSFER
    payment_reference VARCHAR(100),
    paid_at TIMESTAMP WITH TIME ZONE,
    paid_amount DOUBLE PRECISION,
    payment_notes TEXT,

    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rental_invoices_contract_id ON rental_invoices(contract_id);
CREATE INDEX IF NOT EXISTS idx_rental_invoices_landlord_id ON rental_invoices(landlord_id);
CREATE INDEX IF NOT EXISTS idx_rental_invoices_tenant_id ON rental_invoices(tenant_id);
CREATE INDEX IF NOT EXISTS idx_rental_invoices_status ON rental_invoices(status);
CREATE INDEX IF NOT EXISTS idx_rental_invoices_month_year ON rental_invoices(billing_year, billing_month);

-- Bảng lưu trữ ảnh công tơ điện nước hoặc phiếu thu dạng nhị phân nếu cần
CREATE TABLE IF NOT EXISTS rental_invoice_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES rental_invoices(id) ON DELETE CASCADE,
    attachment_type VARCHAR(32) NOT NULL, -- ELECTRICITY_METER, WATER_METER, PAYMENT_RECEIPT
    file_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    file_data BYTEA,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rental_invoice_attachments_invoice_id ON rental_invoice_attachments(invoice_id);
