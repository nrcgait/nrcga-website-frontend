-- Board seats are their own list, separate from a company's stakeholder (industry) group.
-- A seat has at most one holder, and a member holds at most one seat.

-- One spelling for telecom, so those companies match the dropdown.
UPDATE members SET stakeholder_group = 'Telecom'
WHERE TRIM(stakeholder_group) IN ('Telecommunication', 'Telecommunications');

-- Industry choices for stakeholder members, editable in the admin.
CREATE TABLE IF NOT EXISTS industry_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

INSERT OR IGNORE INTO industry_groups (id, name) VALUES
  ('group-alliance', 'Alliance Representative'),
  ('group-design-engineering', 'Design Engineering'),
  ('group-electric', 'Electric'),
  ('group-excavator', 'Excavator'),
  ('group-gas', 'Gas'),
  ('group-locator', 'Locator'),
  ('group-one-call', 'One-Call'),
  ('group-pipeline', 'Pipeline'),
  ('group-public-works', 'Public Works'),
  ('group-regulator', 'Regulator'),
  ('group-road-builder', 'Road Builder'),
  ('group-sewer', 'Sewer'),
  ('group-telecom', 'Telecom'),
  ('group-water', 'Water');

-- Keep any other group already in use.
INSERT OR IGNORE INTO industry_groups (id, name)
SELECT lower(hex(randomblob(16))), TRIM(stakeholder_group)
FROM members
WHERE type = 'Stakeholder' AND TRIM(COALESCE(stakeholder_group, '')) != '';

CREATE TABLE IF NOT EXISTS board_seats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  member_id TEXT UNIQUE REFERENCES members(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO board_seats (id, name) VALUES
  ('seat-alliance', 'Alliance Representative'),
  ('seat-design-engineering', 'Design Engineering'),
  ('seat-electric', 'Electric'),
  ('seat-excavator', 'Excavator'),
  ('seat-gas', 'Gas'),
  ('seat-locator', 'Locator'),
  ('seat-northern-nevada', 'Northern Nevada Representative'),
  ('seat-one-call', 'One-Call'),
  ('seat-pipeline', 'Pipeline'),
  ('seat-public-works', 'Public Works'),
  ('seat-regulator', 'Regulator'),
  ('seat-road-builder', 'Road Builder'),
  ('seat-sewer', 'Sewer'),
  ('seat-telecom', 'Telecom'),
  ('seat-water', 'Water');

-- Keep any current director whose group is spelled differently from the list above.
INSERT OR IGNORE INTO board_seats (id, name)
SELECT lower(hex(randomblob(16))), TRIM(stakeholder_group)
FROM members
WHERE type = 'Stakeholder' AND is_board_member = 1 AND TRIM(COALESCE(stakeholder_group, '')) != '';

-- Move current directors into their seats.
UPDATE board_seats
SET member_id = (
  SELECT m.id FROM members m
  WHERE m.type = 'Stakeholder' AND m.is_board_member = 1
    AND TRIM(m.stakeholder_group) = board_seats.name COLLATE NOCASE
  ORDER BY m.active DESC, m.id
  LIMIT 1
);
