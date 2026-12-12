-- Replace legacy import prefix/labels (no third-party brand in UI or audits).

UPDATE master_items
SET search_names = regexp_replace(search_names, 'blinkit\s*:', 'ext:', 'gi')
WHERE search_names ~* 'blinkit';

UPDATE vendor_listings
SET search_names = regexp_replace(search_names, 'blinkit\s*:', 'ext:', 'gi')
WHERE search_names ~* 'blinkit';

UPDATE categories
SET description = regexp_replace(description, 'blinkit\s+import', 'External catalog import', 'gi')
WHERE description ~* 'blinkit';