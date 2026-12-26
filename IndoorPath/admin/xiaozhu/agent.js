import { request, publications, segment, canMaintainMap as canWrite } from "../api.js";
import { plan, plain, compareRecords } from "./commands.js";
import {
  inspect,
  stats,
  routeCheck,
  find,
  versions,
  wifi,
  inventory,
  atFloor,
  link,
  result,
} from "./inspect.js";
import { readAttachment } from "./files.js";
import { identifyStair } from "./stairVision.js";
import { audit, auditRequest } from "./audit.js";
import { floorScope } from "./floorScope.js";

export const root = "/admin/xiaozhu";
export { canWrite };
export const personal = (c) => ["person", "shield"].includes(c.tab);
export function caption(c) {
  if (personal(c) || !c.building) return c.page;
  return [
    c.name,
    c.page,
    ...(["plan", "room", "go"].includes(c.tab) ? [c.floor + "F"] : []),
  ].join(" · ");
}
const help = {
  plan: "在「楼层地图」打开草稿，选择楼层。选中房间可修改名称、门牌或用途。点「导航点」或按 N 可在图上添加、拖动和连接导航点。改完点「保存到草稿」。",
  room: "在「房间目录」选好楼层，按核对状态筛选。点「编辑」改名称和用途，点「在地图编辑」调整房间位置。",
  layers: "在「楼层管理」打开草稿，选择楼层并设置默认起点、目的地和是否开放导航。",
  route:
    "在「通道管理」按类型和楼层筛选，勾选需要调整的通道，点「批量封闭」。发布版可批量解除紧急封闭，确认后立即生效。草稿里的封闭和开放要等发布后生效。",
  clock:
    "在「版本记录」点「查看地图」打开历史版本。可以让我对比当前版本和草稿，确认无误后由管理员发布。",
  go: "在「漫游管理」选楼层，点击门查看门牌。要改楼梯落点，先点「查看落点」，再告诉我「这个楼梯的落点往后挪一米」。往后指面向楼梯退向走廊。手动修改门牌或通道后点「保存漫游设置」。",
  shield:
    "在「账号管理」点「修改权限」调整角色。勾选其他账号后，可批量启用或停用，原有角色会保留。停用后这些账号将立即退出。",
  person:
    "点「批量导入」可新增校内人员。重置密码前请先核实身份，按登录状态筛选或点「按名单勾选」粘贴学号和工号。点「批量重置密码」，核对人数和编号后点「确认重置」。",
  info: "在「地点资料」搜索房间或地标，维护别名、入口说明和设施位置。清理过期资料时可勾选多条记录，点「批量删除」。确认后立即生效。",
  report:
    "在「楼栋管理」可查看各楼栋的发布和草稿状态。新增楼栋后，先到楼层管理导入地图。",
};
export function suggestions(c) {
  if (personal(c))
    return [
      ["info", "这个页面怎么用"],
      ["search", c.tab === "person" ? "怎么批量导入校内人员" : "如何调整账号角色"],
    ];
  if (!c.current)
    return [
      ["info", "这个页面怎么用"],
      ["report", "打开楼栋管理"],
    ];
  let first = {
    plan: c.selected ? ["pin", "查看这个房间"] : ["search", "巡检当前楼层"],
    room: ["room", "本层哪些房间待现场核对"],
    go: ["cube", "检查本层漫游门牌"],
    route: ["route", "检查跨楼层通道"],
    clock: ["clock", "对比草稿和发布版"],
    layers: ["layers", "检查全楼地图"],
  }[c.tab] || ["info", "这个页面怎么用"];
  return [
    first,
    ["report", "生成全楼巡检报告"],
    c.tab === "clock" ? ["wifi", "分析 Wi-Fi 采样"] : ["clock", "对比草稿和发布版"],
  ];
}
const menuFor = (q, c) => c.tabs.find(([, name]) => q.includes(name));
const contextFor = (q, c) => {
  if (personal(c)) return "";
  const rooms = inventory(c.current);
  const selected = rooms.find((r) => r.floor === c.floor && r.id === c.selected);
  const summary = {
    building: c.name,
    version: c.status,
    floor: c.floor,
    activeStair: c.activeStair,
    selected: selected?.code,
    levels: c.current?.map.manifest.levels.map((l) => [l.floor, l.navigable, l.places]),
    closed: c.view === "live" ? Object.keys(c.restrictions?.closed || {}) : undefined,
    pages: c.tabs.map((t) => t[1]),
    draft: !!c.draft,
    help: help[c.tab],
    rooms: rooms
      .filter(
        (r) => r.floor === c.floor || r.floor === atFloor(q, c) || q.includes(r.code),
      )
      .map((r) => [r.floor, r.code, r.name, r.purpose, r.verified]),
  };
  return JSON.stringify(summary).slice(0, 22000);
};

function jump(q, c) {
  const tab = menuFor(q, c);
  const floor = atFloor(q, c);
  if (tab) {
    const target = { tab: tab[0] };
    if (floor && ["plan", "go", "room"].includes(target.tab)) target.floor = floor;
    return {
      text: "打开" + tab[1] + (target.floor ? " · " + floor + "F" : ""),
      jump: target,
    };
  }
  if (!c.current || personal(c)) return;
  if (
    /^\D*(?:打开|切换到|去|查看)(?:第)?[一二三四五六七八\d]+(?:楼|层|F)(?:的)?(?:地图|漫游)?$/i.test(
      q,
    ) &&
    floor
  )
    return {
      text: "打开 " + floor + "F " + (q.includes("漫游") ? "漫游管理" : "楼层地图"),
      jump: { tab: q.includes("漫游") ? "go" : "plan", floor },
    };
  const lookup = find(q, c);
  if (lookup.items.length === 1) return { ...lookup, jump: lookup.items[0].target };
  return lookup;
}

function mapHelp(q, c) {
  const question = q.match(/(?:怎么|如何)(.+)/)?.[1];
  if (!question) return;
  const permission = canWrite(c.role) ? "" : "当前账号只能查看，请由管理员或采集员操作。";
  if (/导航点/.test(q) && /新增|添加|修改|改名|移动|拖动|删除|连线|改绑/.test(question))
    return result(
      permission +
        "在「楼层地图」打开草稿，点「导航点」或按 N。点「新增导航点」后在图上放置。选中已有点可拖动、改名、用「地图连线」连接其他点，或点「删除导航点」。若删除按钮不可用，按右侧提示先改绑或解除引用。最后点「保存到草稿」。",
      [link("打开楼层地图", "plan", c.draft ? { view: "draft" } : {})],
    );
  if (
    c.building === "shuangli" &&
    /电梯|[AB]\s*梯/i.test(q) &&
    /封闭|恢复通行|解封/.test(question) &&
    !/漫游/.test(q)
  )
    return result(
      permission +
        "在「通道管理」切到已发布地图。上方是「中央电梯 A」，下方是「中央电梯 B」。在对应行点「紧急封闭」或「恢复通行」，填写原因后确认。只影响这一部电梯，地图、导航和漫游都会更新。",
      [link("打开通道管理", "route", c.live ? { view: "live" } : {})],
    );
}

function intent(q, c) {
  if (
    /^(打开|切换到|带我去|前往|跳转到|定位到|进入|去看)/.test(q) &&
    !/[?？]|怎么|如何/.test(q)
  )
    return "go";
  if (/这个页面怎么用|操作指引|怎么批量导入|如何调整账号角色|^帮助$/.test(q))
    return "help";
  if (personal(c)) return;
  if (/wi[\s‐‑–—-]?fi|热点|采样|补采/i.test(q)) return "wifi";
  if (/版本对比|对比|比较|草稿.{0,8}(差异|变化)|发布前/.test(q)) return "versions";
  if (/漫游/.test(q) && /检查|核对|差异|状态|巡检|哪些/.test(q)) return "roam";
  if (/巡检|检查.*(地图|房间|楼层|全楼)|缺漏|查缺|孤立/.test(q)) return "inspect";
  if (/统计|有多少|共几|巡检报告|生成报告|多少间/.test(q)) return "report";
  if (
    /跨楼层|通行情况|怎么走|走不通|到不了|路线|绕路|不能到|换层|无法到达|不可达|不能到达|导航失败/.test(
      q,
    )
  )
    return "route";
  if (
    /查找|查看|搜索|哪些房间|待(?:现场)?核对|未核对|待确认|待核实|在哪里|在哪儿|这个房间|^找|^[东西]?\d{3,}$/.test(
      q,
    )
  )
    return "find";
}

async function runTool(tool, q, c, roam, signal) {
  if (tool === "help") {
    const [tab, name] = menuFor(q, c) || [c.tab, c.page];
    return result(help[tab], [link("定位到「" + name + "」", tab, { highlight: true })]);
  }
  if (tool === "go") return jump(q, c);
  if (personal(c) || !c.current) return;
  switch (tool) {
    case "inspect":
      return inspect(q, c);
    case "report":
      return stats(c);
    case "find":
      return find(q, c);
    case "route":
      return routeCheck(q, c);
    case "wifi":
    case "roam":
      return audit(
        { scope: floorScope(q, c), topics: [tool] },
        c,
        roam,
        signal,
        () => {},
      );
    case "versions": {
      const ids = Array.from(q.matchAll(/(?:第\s*)?(\d+)\s*版/g), (match) =>
        Number(match[1]),
      );
      if (!ids.length) return versions(c);
      const api = publications(c.building);
      const list = [];
      for (let p = 1; ; p++) {
        signal.throwIfAborted();
        const rows = await api.versions(p);
        list.push(...rows.items);
        if (
          list.length >= rows.total ||
          !rows.items.length ||
          ids.every((id) => list.some((r) => r.revision === id))
        )
          break;
      }
      const selected = ids.map((id) => list.find((row) => row.revision === id));
      if (selected.some((row) => !row) || selected.length > 2)
        return result("请选择版本记录中存在的一到两个版本。");
      const [a, b] = await Promise.all(selected.map((r) => api.version(r.snapshotId)));
      return versions(c, a, b || (q.includes("草稿") ? c.draft : c.live));
    }
  }
}

const address = /\b(?:[\da-f]{1,2}[:-]){5}[\da-f]{1,2}\b/i;
export async function answer({
  text,
  context: c,
  history,
  file,
  signal,
  progress,
  readRoam,
  actionsEnabled = false,
  readFile = readAttachment,
  recognizeStair = identifyStair,
  showImage,
}) {
  let q = plain(text);
  const roam =
    c.building === "shuangli" && c.online
      ? (readRoam ??
        (() =>
          request(
            "/admin/publications/" + segment(c.building) + "/roam",
            "GET",
            undefined,
            false,
            signal,
          )))
      : null;
  async function localChange(context = c) {
    const change = plan(q, context, null);
    return change?.needsRoam && roam ? plan(q, context, await roam()) : change;
  }
  let attachment = {};
  if (file) {
    if (personal(c))
      return result("账号和人员页面不处理附件。请在名册里用「批量导入」。");
    progress("正在读取附件");
    let source;
    attachment = await readFile(file, (canvas) => {
      source = canvas;
      showImage?.(canvas);
    });
    signal.throwIfAborted();
    if (attachment.image && q && c.current) {
      const change = await localChange({ ...c, stairPhoto: true });
      if (change?.stairFloor) {
        const { stairFloor: floor, choices, movement } = change;
        progress("正在比对 " + floor + "F 的楼梯画面");
        const previews = new Map();
        let stair,
          unavailable = false;
        try {
          stair = await recognizeStair({
            source,
            image: attachment.image,
            context: c,
            floor,
            signal,
            onPreview: (id, url) => previews.set(id, url),
          });
        } catch (e) {
          if (e.status === 401 || e.status === 403) throw e;
          unavailable = true;
        }
        signal.throwIfAborted();
        // The visual result can only select an existing local proposal. It
        // never supplies a command, floor, movement, version or permission.
        const choice = choices.find((item) => item.id === stair);
        if (choice)
          return choice.command
            ? {
                ...choice,
                text:
                  "图中是 " +
                  choice.label +
                  "。漫游落点" +
                  movement +
                  "，地图和导航保持原样。",
              }
            : choice;
        return {
          text:
            (unavailable
              ? "识图服务暂时不可用。"
              : stair === null
                ? "图里有多处楼梯。"
                : "从图片里没能确认是哪处楼梯。") +
            "请点选 " +
            floor +
            "F 的楼梯，落点将" +
            movement +
            "。",
          choices: choices.map((item) => ({ ...item, preview: previews.get(item.id) })),
        };
      }
      if (change) return change;
    }
    if (attachment.samples) return wifi(attachment.samples);
    if (attachment.rows) return compareRecords(c, attachment.rows);
    if (address.test(attachment.document || ""))
      return result("请使用小程序导出的 Wi-Fi 采样 JSON，热点编号只在本机分析。");
  } else {
    if (/^\s*[\[{]/.test(q)) {
      try {
        const data = JSON.parse(q);
        const samples = Array.isArray(data) ? data : data.samples;
        if (Array.isArray(samples)) return wifi(samples);
      } catch {
        /* Sensitive sample text stays local. */
      }
      return result("请上传完整的 Wi-Fi 记录 JSON 文件。");
    }
    if (address.test(q))
      return result("请用加号上传 Wi-Fi 采样 JSON，热点编号只在本机分析。");
    if (!personal(c) && c.current) {
      const guidance = mapHelp(q, c);
      if (guidance) return guidance;
      // A question about a specific destination should use the same route
      // tool even when it is phrased as an inspection.
      if (
        /导航|路线|可达/.test(q) &&
        /检查|核查|排查|测试|可达|怎么走|导航失败/.test(q) &&
        !/漫游|地图|wi[\s‐‑–—-]?fi|热点|巡检报告|改为|设为|改成/i.test(q) &&
        (/\d{3,}/.test(q) ||
          inventory(c.current).some((r) => r.code?.length >= 2 && q.includes(r.code)))
      )
        return routeCheck(q, c);
      const check = auditRequest(q, c);
      if (check) {
        progress("正在核对" + c.name);
        return audit(check, c, roam, signal, progress);
      }
      const change = await localChange();
      if (change) return change;
    }
    if (c.tab === "person" && /重置密码|按名单勾选/.test(q)) return result(help.person);
    if (/发布地图|发布草稿|回退版本|回滚|删除账号|重置密码|放弃草稿/.test(q)) {
      return result("这项操作需要你在后台亲自确认。小筑不会代为提交。");
    }
    const tool = intent(q, c);
    if (tool) {
      progress("正在核对" + c.page);
      const local = await runTool(tool, q, c, roam, signal);
      if (local) return local;
    }
  }
  if (personal(c))
    return result(help[c.tab], [
      link("定位到「" + c.page + "」", c.tab, { highlight: true }),
    ]);
  progress(file ? "正在识别资料" : "小筑正在思考");
  const data = await request(
    root + "/ask",
    "POST",
    {
      text: q || "请识别附件中的门牌、名称与用途，与现有房间比对。",
      page: c.page,
      actionsEnabled: actionsEnabled && canWrite(c.role),
      facts: contextFor(q, c),
      history,
      ...attachment,
    },
    false,
    signal,
  );
  signal.throwIfAborted();
  if (file && data.rows?.length) return compareRecords(c, data.rows);
  const response = result(data.reply);
  if (!file && data.tool) {
    const fromTool = await runTool(data.tool, data.query || q, c, roam, signal);
    if (fromTool) {
      if (fromTool.jump)
        return result("可以打开相关页面查看。", [
          { label: fromTool.text, target: fromTool.jump },
        ]);
      return fromTool;
    }
  }
  if (data.suggestion && data.suggestion.length <= 180)
    response.suggestion = data.suggestion;
  return response;
}
