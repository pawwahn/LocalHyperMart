-- Plaintext shown only to the order buyer via authenticated API until the OTP is verified.
ALTER TABLE delivery_otps ADD COLUMN buyer_display_code VARCHAR(6);