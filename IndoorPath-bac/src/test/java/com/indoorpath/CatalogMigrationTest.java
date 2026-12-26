package com.indoorpath;

import com.indoorpath.catalog.RoamSettings.Config;
import com.indoorpath.catalog.RoamSettings.Door;
import db.migration.V18__SeventhFloorPlates;
import db.migration.V20__ArchiveDoorPlates;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:catalog;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@ActiveProfiles("local")
class CatalogMigrationTest {
    @Autowired JdbcClient jdbc;

    private int count(String query) {
        if (!query.startsWith("static_asset") && !query.startsWith("active_catalog")) {
            query += (query.contains(" WHERE ") ? " AND " : " WHERE ")
                    + (query.startsWith("connector_stop s ") ? "s." : "") + "snapshot_id='shuangli-8f-v7'";
        }
        return jdbc.sql("SELECT COUNT(*) FROM " + query).query(Integer.class).single();
    }

    @Test
    void snapshotKeepsRoomIdentitiesAndExcludesIllustrations() {
        assertThat(count("active_catalog WHERE snapshot_id='shuangli-8f-v7'")).isOne();
        assertThat(count("floor_plan WHERE navigable")).isEqualTo(8);
        assertThat(count("floor_plan WHERE NOT navigable")).isZero();
        assertThat(count("room")).isEqualTo(162);
        assertThat(count("room WHERE floor_no=1")).isEqualTo(33);
        assertThat(count("room WHERE floor_no=2")).isEqualTo(28);
        assertThat(count("room WHERE room_code LIKE '%6102'")).isEqualTo(2);
        assertThat(count("room WHERE room_id='wc-east-men'")).isEqualTo(8);
        assertThat(count("room WHERE numbered")).isEqualTo(136);
        assertThat(count("room WHERE NOT numbered AND verified")).isEqualTo(24);
        assertThat(count("room WHERE NOT numbered AND NOT verified AND room_id='wc-east-women' AND floor_no IN (2,8)")).isEqualTo(2);
        assertThat(count("room WHERE floor_no=3 AND room_id IN ('西6301','西6303') AND room_name='办公室' AND verified")).isEqualTo(2);
        assertThat(count("room WHERE floor_no=4 AND room_id='6415' AND shape_json LIKE '%marked%' AND verified")).isOne();
        assertThat(count("static_asset")).isEqualTo(3);
    }

    @Test
    void archiveDoorsAreSeparateDestinationsAndPreviousSettingsFollowTheDoor() {
        assertThat(count("room WHERE floor_no=5 AND room_name='档案室' AND verified")).isEqualTo(2);
        assertThat(count("room WHERE room_code='西6502' AND door_x=-53 AND shape_json NOT LIKE '%otherDoors%'")).isOne();
        assertThat(count("room WHERE room_code='西6504' AND door_x=-38.5 AND anchor_id='西6502-2-approach'")).isOne();
        assertThat(count("room WHERE floor_no=6 AND shape_json LIKE '%marked%'")).isEqualTo(5);
        assertThat(jdbc.sql("SELECT COUNT(*) FROM room WHERE snapshot_id='shuangli-8f-v4' AND floor_no=5 AND room_name='档案室'")
                .query(Integer.class).single()).isOne();
        var old = new Config(3L, List.of(8), List.of("lift"), Map.of(
                "5/西6502-2", new Door("named", "第二档案室", null),
                "5/西6501", new Door("link", null, "西6502-2")));
        var next = V20__ArchiveDoorPlates.remap(old);
        assertThat(next.revision()).isEqualTo(4L);
        assertThat(next.closedFloors()).isEqualTo(old.closedFloors());
        assertThat(next.closedLinks()).isEqualTo(old.closedLinks());
        assertThat(next.doors()).containsExactlyInAnyOrderEntriesOf(Map.of(
                "5/西6504", old.doors().get("5/西6502-2"),
                "5/西6501", new Door("link", null, "西6504")));
        assertThat(V20__ArchiveDoorPlates.remap(next)).isEqualTo(next);
    }

    @Test
    void galleryAndDoorPlatesShareOnePublicationAndKeepTheEarlierSurvey() {
        assertThat(count("room WHERE floor_no=2 AND room_id='6207' AND door_z=16.75")).isOne();
        assertThat(count("room WHERE floor_no=3 AND room_code='东6316' AND room_name='多功能报告厅' AND verified")).isOne();
        assertThat(count("room WHERE floor_no=4 AND room_code='西6414' AND room_name='设备库房'")).isOne();
        assertThat(count("room WHERE floor_no=6 AND room_id='6610' AND room_code='西6610'")).isOne();
        assertThat(count("room WHERE floor_no=8 AND room_code='东6813' AND room_name='信息安全工作室'")).isOne();
        assertThat(jdbc.sql("SELECT room_name FROM room WHERE snapshot_id='shuangli-8f-v3' AND floor_no=3 AND room_id='6316'")
                .query(String.class).single()).isEqualTo("教室");
    }

    @Test
    void seventhFloorUsesTheDoorPlatesAndPreservesTheEarlierSurvey() {
        assertThat(count("room WHERE floor_no=7 AND room_id='6710' AND door_x=8.5")).isOne();
        assertThat(count("room WHERE floor_no=7 AND room_id='6716'")).isZero();
        assertThat(count("room WHERE floor_no=7 AND room_code='东6713' AND room_name='实验中心办公室'")).isOne();
        assertThat(jdbc.sql("SELECT room_code FROM room WHERE snapshot_id='shuangli-8f-v2' AND floor_no=7 AND room_id='6716'")
                .query(String.class).single()).isEqualTo("东6716");
    }

    @Test
    void plateCorrectionMovesEachDoorAndItsLinkOnlyOnce() {
        var old = new Config(8L, List.of(5), List.of("west"), Map.of(
                "7/6712", new Door("named", "第一间", null),
                "7/6714", new Door("named", "第二间", null),
                "7/6716-2", new Door("link", null, "6716"),
                "6/6610", new Door("unused", null, null)));
        var corrected = V18__SeventhFloorPlates.remap(old);
        assertThat(corrected.revision()).isEqualTo(9L);
        assertThat(corrected.closedFloors()).isEqualTo(old.closedFloors());
        assertThat(corrected.closedLinks()).isEqualTo(old.closedLinks());
        assertThat(corrected.doors()).containsExactlyInAnyOrderEntriesOf(Map.of(
                "7/6710", old.doors().get("7/6712"),
                "7/6712", old.doors().get("7/6714"),
                "7/6714-2", new Door("link", null, "6714"),
                "6/6610", old.doors().get("6/6610")));
    }

    @Test
    void updatedSurveyFollowsThePlateAndPreservesOldVersions() {
        assertThat(count("room WHERE room_code='西6510' AND room_name='设备库房' AND verified")).isOne();
        assertThat(count("room WHERE room_code='东6417' AND room_name='设备维修间'")).isOne();
        assertThat(count("room WHERE floor_no=8 AND room_id IN ('6814','6815')")).isZero();
        assertThat(count("room WHERE floor_no=8 AND room_id IN ('6818','6821') AND verified")).isEqualTo(2);
        assertThat(jdbc.sql("SELECT room_code FROM room WHERE snapshot_id='shuangli-8f-v5' AND floor_no=5 AND room_id='west-utility'")
            .query(String.class).single()).isEqualTo("无用途");
        var saved = new Config(7L, List.of(3), List.of("west"), Map.of(
                "5/west-utility",new Door("named","库房",null),
                "8/6816-2",new Door("link",null,"6816"), "8/6814",new Door("unused",null,null)));
        var updated = db.migration.V22__SurveyDoorPlates.remap(saved);
        assertThat(updated.revision()).isEqualTo(8L);
        assertThat(updated.closedFloors()).isEqualTo(saved.closedFloors());
        assertThat(updated.doors()).containsExactlyInAnyOrderEntriesOf(Map.of(
                "5/西6510",saved.doors().get("5/west-utility"),"8/6818-2",new Door("link",null,"6818"),
                "8/6816",saved.doors().get("8/6814")));
    }

    @Test
    void graphPreservesBlockedStairsAndStarts() {
        assertThat(count("connector_stop WHERE connector_id='west-stairs' AND floor_no>5")).isZero();
        assertThat(count("connector_stop WHERE connector_id='west-stairs'")).isEqualTo(5);
        assertThat(count("route_node")).isEqualTo(278);
        assertThat(count("route_edge")).isEqualTo(273);
        assertThat(count("route_node WHERE start_order IS NOT NULL")).isEqualTo(69);
        assertThat(count("route_node WHERE node_id='east-stair-start' AND navigation_disabled")).isEqualTo(8);
        assertThat(count("floor_connector WHERE NOT is_locked")).isEqualTo(4);
        assertThat(count("floor_connector WHERE connector_id='central-stairs'")).isOne();
        assertThat(count("connector_stop WHERE connector_id='central-stairs'")).isEqualTo(7);
        assertThat(count("route_node WHERE floor_no=1 AND node_id='central-stair-start' AND kind='exit' "
                + "AND navigation_disabled AND start_order IS NULL AND node_name='双理楼出口'")).isOne();
        assertThat(count("route_node WHERE floor_no=2 AND node_id='central-stair-start' AND kind='stairs' "
                + "AND NOT navigation_disabled AND start_order IS NOT NULL")).isOne();
        assertThat(count("connector_stop s JOIN floor_connector c ON c.snapshot_id=s.snapshot_id "
                + "AND c.connector_id=s.connector_id JOIN route_node n ON n.snapshot_id=s.snapshot_id "
                + "AND n.floor_no=s.floor_no AND n.node_id=s.node_id WHERE NOT c.is_locked "
                + "AND NOT n.navigation_disabled")).isEqualTo(22);
    }
}
