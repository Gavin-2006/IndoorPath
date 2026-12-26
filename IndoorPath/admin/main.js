import { createApp, h } from "vue";
import { icons } from "./icons.js";
import App from "./App.vue";
import SessionWarning from "./SessionWarning.vue";
import "./styles.css";

createApp(App)
  .component("SessionWarning", SessionWarning)
  .component("Icon", {
    props: { name: String, size: { type: Number, default: 18 } },
    setup: (props) => () =>
      h(
        "svg",
        {
          class: "icon",
          focusable: false,
          width: props.size,
          height: props.size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.75,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": true,
        },
        [h("path", { d: icons[props.name] })],
      ),
  })
  .mount("#app");
