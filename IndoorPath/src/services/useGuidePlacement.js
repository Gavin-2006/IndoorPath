import { getCurrentInstance, ref, onBeforeUnmount } from "vue";
import { guidePlacement, guideSteps } from "./newcomerGuide.js";

// Canvas markers can finish painting after the page's first layout pass.
// Ignore late measurements when the visitor has already moved on.
export function useGuidePlacement(frameSelector, atlas, actions = {}) {
  const owner = getCurrentInstance().proxy;
  const placement = ref(null);
  let measurement = 0,
    retry;
  function clearGuide() {
    measurement++;
    clearTimeout(retry);
    placement.value = null;
  }
  function measureGuide(index, attempt = 0) {
    const version = ++measurement;
    clearTimeout(retry);
    const step = guideSteps[index];
    const targets = actions[step.selector];
    const query = uni.createSelectorQuery().in(owner);
    query.select(frameSelector).boundingClientRect();
    query.select(step.selector).boundingClientRect();
    if (step.buttons) query.selectAll(step.buttons).boundingClientRect();
    query.exec(([frame, box, buttons]) => {
      if (version !== measurement) return;
      const target = step.map && box ? atlas.value?.guideMarker(step.map, box) : box;
      const controls = step.buttons ? buttons : [target];
      if (frame?.width && target?.width && controls?.length === (targets?.length ?? 1)) {
        const layout = guidePlacement(frame, target, index);
        layout.action = target.action;
        layout.controls = controls.map((rect, i) => ({
          title: step.map ? target.title : targets[i].title,
          style: {
            left: rect.left - frame.left + "px",
            top: rect.top - frame.top + "px",
            width: rect.width + "px",
            height: rect.height + "px",
          },
        }));
        placement.value = layout;
      } else if (attempt < 12) {
        retry = setTimeout(() => measureGuide(index, attempt + 1), 80);
      } else placement.value = null;
    });
  }
  onBeforeUnmount(clearGuide);
  return { placement, measureGuide, clearGuide };
}
