<template>
  <view
    v-if="allowed"
    @touchstart="recordActivity"
    @tap="recordActivity"
    :style="motionStyle"
    class="page building-info"
  >
    <view class="building-hero">
      <view
        ><text>知楼 · 楼层地图</text
        ><view>{{ liveCatalog?.manifest.building.name || building.name }}</view
        >共 {{ totalFloors }} 层 · {{ rooms.length }} 个地点</view
      >
      <image :src="guideSrc" @error="fallbackGuide" mode="aspectFit" />
    </view>
    <view v-if="nextCatalogReady" class="info-copy">地图已更新，重新打开后生效。</view>
    <view v-else-if="catalogNotice" class="info-copy" role="status">{{
      catalogNotice
    }}</view>
    <view class="section-label">楼层介绍</view>
    <button
      class="level-row"
      v-for="option in floorOptions"
      :key="option.floor"
      @click="openMap(option.floor)"
    >
      <text>{{ option.label }}</text
      ><view
        >{{ countPlaces(option.floor) }} 个地点<text>{{
          examples(option.floor)
        }}</text></view
      >
      <GuideIcon name="forward" :size="16" color="#69665f" />
    </button>
    <template v-if="studyRange">
      <view class="scope-note"
        ><text>{{ studyRange }}</text
        >仅供参考，暂不能导航。</view
      >
      <view class="study-floors">
        <button v-for="n in studyFloors" :key="n" @click="openMap(n)">{{ n }}F</button>
      </view>
    </template>
    <view class="section-label">楼梯与电梯</view>
    <view
      v-for="link in links"
      :key="link.id"
      class="passage"
      :class="{ closed: link.locked, unknown: !link.locked && !passagesVerified }"
    >
      <GuideIcon
        :name="link.kind"
        :color="link.locked ? '#ae4225' : passagesVerified ? '#296052' : '#69665f'"
        :size="18"
      />
      <text
        >{{ link.name }} · {{ link.range }}
        {{
          link.locked
            ? " 暂停通行。" + (link.disabledReason || "")
            : passagesVerified
              ? " 可通行"
              : " 通行情况待确认"
        }}</text
      >
    </view>
    <view class="info-copy" v-if="statusHint">{{ statusHint }}</view>
    <view v-for="(reason, target) in status?.closed" :key="target" class="info-copy"
      >{{ status.targets[target] || "通道" }} · {{ reason }}</view
    >
    <template v-if="liveCatalog?.closedPassages?.length">
      <view class="section-label">临时封闭的走廊</view>
      <view
        v-for="c in liveCatalog.closedPassages"
        :key="c.floor + '-' + c.edge"
        class="info-copy"
      >
        {{ c.floor }}F · {{ c.from }} 至 {{ c.to }} · {{ c.reason }}
      </view>
    </template>
    <template v-if="placeChanges.length">
      <view class="section-label">地点更新</view>
      <view
        class="info-copy"
        v-for="change in placeChanges"
        :key="change.revision + '-' + change.from"
        >第 {{ change.revision }} 版 · {{ change.note }}</view
      >
    </template>
    <view class="section-label">地图与位置</view>
    <view class="info-copy">黄色为西区，蓝色为东区，绿色为卫生间。位置以现场为准。</view>
    <view class="info-copy">导航从所选位置开始，记录 Wi-Fi 不会改变起点。</view>
    <button class="secondary-button" @click="locate">确认当前位置</button>
    <button class="secondary-button" @click="openMap()">返回地图</button>
  </view>
</template>
<script setup>
import { usePageAccess } from "../../services/pageAccess.js";
import { recordActivity } from "../../services/account.js";
const allowed = usePageAccess();
import {
  useGuideImage,
  nextCatalogReady,
  catalogNotice,
  liveCatalog,
} from "../../services/catalogSync.js";
const { guideSrc, fallbackGuide } = useGuideImage("door.svg");
import { computed } from "vue";
import { carFromLink } from "../../data/liftCars.js";
import { passagesVerified, status, statusHint } from "../../services/passages.js";
import { useInteraction } from "../../services/interaction.js";
import GuideIcon from "../../components/GuideIcon.vue";
import {
  getFloor,
  allRooms as rooms,
  floorOptions,
  totalFloors,
} from "../../data/building.js";
import { floorConnections } from "../../data/floorConnections.js";
import { placeChanges } from "../../data/placeChanges.js";
import { studyRange, studyFloors } from "../../data/atlasLevels.js";
const { motionStyle } = useInteraction();
const building = getFloor(1).building;
const reason = (link) =>
  status.value?.closed["connector:" + link.id] ||
  (carFromLink(link.id) && status.value?.closed["connector:central-lifts"]);
const links = computed(() =>
  floorConnections.map((link) => ({
    ...link,
    locked:
      link.locked ||
      !!reason(link) ||
      link.stops.filter((p) => !status.value?.closed["floor:" + p.floor]).length < 2,
    disabledReason: link.disabledReason || reason(link),
    range: link.stops[0].floor + "–" + link.stops.at(-1).floor + "F",
  })),
);
function examples(n) {
  const list = getFloor(n).numberedRooms;
  return Array.from(new Set(list.map((r) => r.name)))
    .slice(0, 3)
    .join("、");
}
function countPlaces(n) {
  return (
    liveCatalog.value?.manifest.levels.find((l) => l.floor === n)?.places ??
    getFloor(n).rooms.length
  );
}
function locate() {
  uni.navigateTo({ url: "/pages/location/location" });
}
function openMap(n) {
  uni.reLaunch({ url: "/pages/index/index" + (n ? "?viewFloor=" + n : "") });
}
</script>
<style scoped>
.building-info {
  padding: 15px 19px 28px;
}
.building-hero,
.level-row,
.passage,
.scope-note {
  display: flex;
  align-items: center;
  gap: 13px;
}
.building-hero {
  justify-content: space-between;
  min-height: 132px;
  background: linear-gradient(110deg, #f5f2eb, #eee9dd);
  border-radius: 19px;
  padding: 14px 18px;
}
.building-hero image {
  width: 39%;
  height: 98px;
}
.building-hero > view > text {
  font-size: 13px;
  color: var(--ink-muted);
}
.building-hero > view > view {
  margin: 5px 0;
  font-weight: 700;
  font-family: "Songti SC", serif;
  font-size: 26px;
}
.section-label {
  font-size: 18px;
  margin: 20px 0 10px;
}
.level-row,
.scope-note {
  width: 100%;
  min-height: 69px;
  border-bottom: 1px solid var(--line);
  text-align: left;
}
.level-row > text {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-raised);
  width: 44px;
  height: 44px;
  font-weight: 620;
  border-radius: 12px;
}
.level-row > view {
  flex: 1;
  min-width: 0;
  font-weight: 630;
  font-size: 16px;
}
.level-row > view > text {
  display: block;
  color: var(--ink-muted);
  font-size: 13px;
  font-weight: 430;
  margin-top: 3px;
}
.scope-note,
.info-copy,
.passage {
  font-size: 14px;
  line-height: 1.7;
  color: var(--ink-muted);
}
.scope-note {
  min-height: 54px;
}
.study-floors {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}
.study-floors button {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1 0 40px;
  min-height: 44px;
  background: var(--surface-raised);
  border-radius: 10px;
  font-weight: 600;
  font-size: 14px;
}
.scope-note text {
  font-weight: 650;
}
.passage {
  background: #eff6f2;
  color: var(--position);
  border-radius: 14px;
  padding: 12px 14px;
  align-items: flex-start;
  gap: 10px;
}
.passage + .passage {
  margin-top: 6px;
}
.passage.unknown {
  background: var(--surface-subtle);
  color: var(--ink-secondary);
}
.passage.closed {
  background: #fcf0e9;
  color: #92381c;
}
.info-copy {
  margin: 12px 0;
}
.secondary-button {
  background: var(--surface-raised);
  border: 0;
  margin-top: 20px;
}
</style>
