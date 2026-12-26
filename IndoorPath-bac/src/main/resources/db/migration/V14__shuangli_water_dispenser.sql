INSERT INTO guide_knowledge (building_id, place_key, kind, detail)
SELECT a.building_id, '2:西6216', 'facility', '饮水机在双理楼二楼西6216门外，贴墙放置。'
FROM active_catalog a
JOIN room r ON r.snapshot_id = a.snapshot_id
JOIN floor_plan f ON f.snapshot_id = a.snapshot_id AND f.floor_no = 2 AND f.layout_json LIKE '%west6216-water%'
WHERE a.building_id = 'shuangli' AND r.floor_no = 2 AND r.room_id = '西6216'
  AND NOT EXISTS (
      SELECT 1 FROM guide_knowledge k
      WHERE k.building_id = a.building_id AND k.kind = 'facility'
        AND k.place_key = '2:西6216' AND k.detail LIKE '%饮水机%'
  );
