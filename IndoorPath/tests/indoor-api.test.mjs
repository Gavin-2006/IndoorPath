import test from "node:test";
import assert from "node:assert/strict";
import { serviceUrl } from "../src/services/indoorApi.js";
for (const path of [
  "/api/indoorpath/assistant",
  "/api/indoorpath/v1/public/buildings/shuangli",
]) {
  test("微信模拟器优先使用本机 Spring，真机与发布版保留部署域名 " + path, () => {
    const origin = "https://preview.example/";
    assert.equal(
      serviceUrl(path, { dev: true, simulator: true, origin }),
      "http://127.0.0.1:26122" + path,
    );
    assert.equal(
      serviceUrl(path, { dev: true, simulator: false, origin }),
      "https://preview.example" + path,
    );
    assert.equal(
      serviceUrl(path, { dev: false, simulator: true, origin }),
      "https://preview.example" + path,
    );
    assert.equal(serviceUrl(path, { dev: false, simulator: false, origin: "" }), "");
  });
}
