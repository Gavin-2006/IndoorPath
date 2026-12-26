-- Older maps displayed the room name as the use, except for unconfirmed rooms.
ALTER TABLE room ADD COLUMN room_purpose VARCHAR(160);
UPDATE room SET purpose_uncertain = TRUE
WHERE room_name LIKE '%用途待核实%' OR TRIM(room_name) = '';
UPDATE room SET room_purpose = room_name WHERE purpose_uncertain = FALSE;
ALTER TABLE room ADD CONSTRAINT ck_room_purpose CHECK (
    (purpose_uncertain = TRUE AND room_purpose IS NULL) OR
    (purpose_uncertain = FALSE AND room_purpose IS NOT NULL AND TRIM(room_purpose) <> '')
);
