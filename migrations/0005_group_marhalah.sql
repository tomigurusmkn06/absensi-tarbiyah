-- Add the current tarbiyah level without modifying any existing records.
ALTER TABLE groups ADD COLUMN marhalah TEXT
  CHECK (marhalah IS NULL OR length(trim(marhalah)) BETWEEN 1 AND 100);
