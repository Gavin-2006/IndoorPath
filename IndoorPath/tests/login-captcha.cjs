const { dirname, resolve } = require("node:path");

// The deterministic digit source lives in target/test-classes, outside the Spring jar.
// Keep the production handlers and database checks in both browser tests.
function captchaTestServer(jar) {
  return [
    "-Dloader.path=" + resolve(dirname(jar), "test-classes"),
    "-cp",
    jar,
    "org.springframework.boot.loader.launch.PropertiesLauncher",
    "--spring.profiles.include=captcha-test",
  ];
}

const digits = "0372";
async function proof(request, root) {
  const response = await request.get(root + "captcha");
  const { data } = await response.json();
  return { captchaId: data.captchaId, captcha: digits };
}
async function fillCaptcha(page) {
  await page.locator(".captcha-picture > img, .captcha-image").first().waitFor();
  await page.locator(".captcha-row input").fill(digits);
}
module.exports = { captchaTestServer, proof, fillCaptcha };
