-- Grocery SKU photos: 3 → 10 slots (sort_order 0..9).
ALTER TABLE master_item_images
    DROP CONSTRAINT IF EXISTS master_item_images_sort_order_check;
ALTER TABLE master_item_images
    ADD CONSTRAINT master_item_images_sort_order_check
        CHECK (sort_order BETWEEN 0 AND 9);

ALTER TABLE vendor_listing_images
    DROP CONSTRAINT IF EXISTS vendor_listing_images_sort_order_check;
ALTER TABLE vendor_listing_images
    ADD CONSTRAINT vendor_listing_images_sort_order_check
        CHECK (sort_order BETWEEN 0 AND 9);
