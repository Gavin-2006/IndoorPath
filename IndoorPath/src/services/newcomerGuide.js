// Match requests for help with this app locally, before adding an AI turn.
// Complete phrases keep questions such as “我不会用电梯，怎么去东6207” on the route path.
export function requestsGuide(question) {
  if (!question || question.length > 120) return false;
  const text = question
    .trim()
    .toLowerCase()
    .replace(/[\s，。！？、,.!?:：~～“”「」]/g, "")
    .replace(
      /^(?:你好|您好|嗨|哈喽|知楼向导|小知|请问|麻烦|请|可以|能不能|能否|你能|你可以|能)+/,
      "",
    )
    .replace(/(?:一下|好吗|可以吗|吗|呀|呢|啊|吧|嘛|谢谢)+$/, "")
    .replace(
      /(?:这个|这款|这|该)?(?:知楼|小程序|软件|应用|系统|app|地图|导航|ai问路|向导|功能)|这个/g,
      "知楼",
    )
    .replace(/(?:知楼){2,}/g, "知楼")
    .replace(/^(?:我想|我想要|帮我)(?=看|打开|重新|开始|学)/, "")
    .replace(/(?:怎样|如何|咋)/g, "怎么")
    .replace(/(?:要|应该|该)怎么/g, "怎么")
    .replace(/(?:使用|操作)/g, "用")
    .replace(
      /[啊呀呢]?(?:你能|你可以|能不能|可以|能|请)?(?:教教?我|教一下我|带我入门|帮我看看)(?:一下)?/g,
      "教我",
    );

  return [
    /^(?:在哪儿?|打开|进入|重新打开|再看(?:一遍)?|开始|看|查看|重看|重新开始)?(?:知楼)?(?:新手(?:指引|引导|教程|指南)|用教程|用指南|用说明|教程|指引)(?:在哪儿?|怎么打开)?$/,
    /^(?:知楼|这|我|你)?怎么用(?:知楼)?$/,
    /^(?:知楼)?我?(?:还|完全|有点)?(?:不会|不太会|不懂|不知道|不清楚|不太懂)(?:知楼)?(?:怎么)?用(?:知楼)?(?:教我(?:怎么用)?|怎么办)?$/,
    /^教我(?:怎么用|用)?(?:知楼)?(?:怎么用)?$/,
    /^(?:我是新手|我?第一次用)(?:知楼)?(?:怎么用|教我)?$/,
  ].some((pattern) => pattern.test(text));
}

export const guideSteps = [
  {
    selector: ".guide-locate",
    title: "先确认你的位置",
    copy: "点定位按钮，选附近的房间、楼梯或入口作为起点。",
  },
  {
    selector: ".explorer-search",
    title: "搜房间，也可以问路",
    copy: "试着问「从主入口到报告厅怎么走？」也可以在「房间目录」搜房间号或名称。",
  },
  {
    selector: ".mode-tab",
    buttons: ".guide-mode",
    title: "切换地图视角",
    copy: "「整楼」看外观，「分层」看各层布局。知道楼层时，点右侧下拉菜单直接选。",
  },
  {
    selector: ".wing-controls",
    buttons: ".guide-zone",
    title: "选西区或东区找房间",
    copy: "选「西区房间」或「东区房间」看门牌。点「全景」回到分层地图。",
  },
  {
    selector: ".model-space",
    map: "split",
    title: "一级地图 · 选楼层",
    copy: "上下滑动换楼层。点「1F」看一楼。",
  },
  {
    selector: ".tour",
    tour: true,
    title: "二级地图 · 手动漫游",
    copy: "点「手动漫游」试走。推摇杆移动，拖动画面转向，右下角可调倍速。点左上角「地图」继续选房间。确认导航后可选「自动漫游」。",
  },
  {
    selector: ".model-space",
    map: "floor",
    title: "二级地图 · 选房间",
    copy: "点{地点}看详情。点「显示房间号」按门牌找。",
  },
  {
    selector: ".room-model",
    map: "detail",
    title: "三级地图 · 看相邻房间",
    copy: "点{相邻门牌}切换房间。左上角可看整层房间号。",
  },
];

export function guidePlacement(frame, target, index) {
  const pad = 5;
  const x = target.left - frame.left - pad;
  const y = target.top - frame.top - pad;
  const width = target.width + pad * 2;
  const height = target.height + pad * 2;
  const below = frame.height - y - height;
  // Keep the room and the floor above it visible while practising taps.
  const above = y > below && !(guideSteps[index].map && below >= 270);
  const cardWidth = Math.min(344, frame.width - 32);
  const left = Math.max(
    16,
    Math.min(frame.width - cardWidth - 16, x + (width - cardWidth) / 2),
  );
  const arrow = Math.max(21, Math.min(cardWidth - 21, x + width / 2 - left));
  const gap = 17;
  const offset = above ? frame.height - y + gap : y + height + gap;
  return {
    step: index,
    above,
    highlight: {
      top: y + "px",
      left: x + "px",
      width: width + "px",
      height: height + "px",
      borderRadius: index === 0 ? "50%" : "18px",
    },
    card: {
      [above ? "bottom" : "top"]: offset + "px",
      left: left + "px",
      width: cardWidth + "px",
      "--arrow-x": arrow + "px",
      "--available": frame.height - offset - 12 + "px",
    },
  };
}
