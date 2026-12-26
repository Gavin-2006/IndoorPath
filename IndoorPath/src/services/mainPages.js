export const MAP_PAGE = "/pages/index/index";

export function openMainPage(url, fromMap = false) {
  const pages = getCurrentPages();
  for (let index = pages.length - 2; index >= 0; index--) {
    if (`/${pages[index].route}` === url) {
      return uni.navigateBack({ delta: pages.length - 1 - index });
    }
  }
  if (fromMap) return uni.navigateTo({ url });
  if (url !== MAP_PAGE && pages.length > 1) return uni.redirectTo({ url });
  return uni.reLaunch({ url });
}
