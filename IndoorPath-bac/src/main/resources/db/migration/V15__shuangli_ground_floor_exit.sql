-- The disabled 1F door beside the lifts opens outside. The 2F landing is a
-- separate landmark. Preserve local node IDs, corridor edges and surveyed shapes.
UPDATE route_node
SET node_name = '双理楼出口', kind = 'exit'
WHERE floor_no = 1 AND node_id = 'central-stair-start' AND navigation_disabled = TRUE
  AND snapshot_id IN (SELECT snapshot_id FROM catalog_revision WHERE building_id = 'shuangli');

UPDATE facility
SET facility_name = '双理楼出口', kind = 'exit',
    shape_json = REPLACE(REPLACE(shape_json,
        '楼梯（门常关闭）', '双理楼出口（门常关闭）'),
        '这段楼梯通向一楼出口，门平时关着', '电梯旁的出口平时关闭，导航会绕开此处')
WHERE floor_no = 1 AND facility_id = 'central-stair' AND navigation_disabled = TRUE
  AND snapshot_id IN (SELECT snapshot_id FROM catalog_revision WHERE building_id = 'shuangli');

DELETE FROM connector_stop
WHERE connector_id = 'central-stairs' AND snapshot_id IN (
    SELECT c.snapshot_id FROM floor_connector c
    JOIN catalog_revision r ON r.snapshot_id = c.snapshot_id
    WHERE r.building_id = 'shuangli' AND c.connector_id = 'central-stairs' AND c.is_locked = TRUE
);

DELETE FROM floor_connector
WHERE connector_id = 'central-stairs' AND is_locked = TRUE
  AND snapshot_id IN (SELECT snapshot_id FROM catalog_revision WHERE building_id = 'shuangli');
