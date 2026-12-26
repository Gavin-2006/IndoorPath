(() => {
  const D = window.INDOORPATH_PROTOTYPE_DATA;
  const C = {
    bg: "#f5f7ef",
    paper: "#fffefa",
    green: "#316c4d",
    ink: "#263f32",
    muted: "#798770",
    light: "#e8efdf",
    line: "#dfe7d6",
    warm: "#b58c59",
  };
  const screens = [
    ["home", "一楼寻路首页", "browse", "保留地图手势，搜索和选择目的地一眼可见。"],
    ["floor2", "二楼三维导览", "browse", "模型沿用已有数据，禁用楼梯仍保留标记。"],
    ["search", "房间搜索", "browse", "跨层搜索，房号、用途与楼层一起呈现。"],
    ["detail", "房间详情", "browse", "先核对房间，再选择下一步。"],
    ["origin", "确认出发位置", "browse", "人工确认地标，与查看地图的楼层分开。"],
    ["wifi", "Wi-Fi 现场采集", "browse", "读取的是接入点信息，现场标注由用户填写。"],
    ["route1", "跨层路线总览 · 1F", "route", "先显示真实起点所在楼层，竖排路线不跳层。"],
    ["route2", "跨层路线总览 · 2F", "route", "提前查看二楼，不改动起点或步数。"],
    ["local", "同楼层路线", "route", "同层任务省去换层步骤。"],
    ["lift", "电梯方案", "route", "只更换连接方式，不更换起终点。"],
    ["transfer", "手动确认换层", "route", "按钮明确写出到达哪一层后继续。"],
    ["laststep", "终点指引", "route", "继续前往门口，核对现场门牌。"],
    ["confirm", "到达确认", "finish", "二次确认可取消，取消后保留当前路线。"],
    ["done", "导航完成", "finish", "轻量门牌插画与路线票据，给出明确后续入口。"],
    ["empty", "搜索无结果", "error", "条件保留，一键清除后恢复全部地点。"],
    ["unavailable", "无可用路线", "error", "起终点保留，切换方式或重新选择起点。"],
    ["building", "楼宇与通行说明", "error", "明确覆盖范围、禁用通道与信息状态。"],
  ];
  const room = D.floors[1].rooms.find((r) => r.id === "6207");
  let ctx;
  function rr(x, y, w, h, r = 16, fill = C.paper, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  function text(t, x, y, size = 14, color = C.ink, weight = 400, align = "left") {
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(String(t), x, y);
  }
  function wrap(t, x, y, w, size = 13, color = C.muted, line = 22) {
    ctx.font = `400 ${size}px -apple-system, BlinkMacSystemFont, \"PingFang SC\", sans-serif`;
    let row = "";
    for (const ch of t) {
      if (ch === "\n" || ctx.measureText(row + ch).width > w) {
        text(row, x, y, size, color);
        y += line;
        row = ch === "\n" ? "" : ch;
      } else row += ch;
    }
    if (row) text(row, x, y, size, color);
    return y + line;
  }
  function line(x, y, x2, y2, color = C.line, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function dot(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function pill(t, x, y, w = 78) {
    rr(x, y, w, 25, 13, C.light);
    text(t, x + w / 2, y + 17, 11, "#658056", 500, "center");
  }
  function button(t, y, style = "primary", x = 24, w = 342) {
    rr(
      x,
      y,
      w,
      49,
      14,
      style === "primary" ? C.green : C.paper,
      style === "primary" ? null : C.line,
    );
    text(
      t,
      x + w / 2,
      y + 30,
      14,
      style === "primary" ? "#fffef9" : C.green,
      500,
      "center",
    );
  }
  function status(title) {
    text("9:41", 25, 24, 12, C.ink, 600);
    text("▮▮  ▰", 365, 24, 11, C.ink, 400, "right");
    text("‹", 22, 65, 25);
    text(title, 195, 62, 15, C.ink, 500, "center");
    rr(300, 42, 69, 28, 15, "#fbfcf7", C.line);
    text("•••   ⊙", 334, 61, 15, C.ink, 400, "center");
  }
  function heading(kicker, title, copy) {
    text(kicker, 24, 112, 10, "#718666", 500);
    text(title, 24, 149, 25, C.ink, 600);
    if (copy) wrap(copy, 24, 175, 340, 13);
  }
  function nav(active = "map") {
    rr(0, 775, 390, 69, 0, C.paper);
    line(0, 775, 390, 775);
    const items = [
      ["map", "◇", "寻路"],
      ["search", "⌕", "找房间"],
      ["origin", "◎", "起点"],
      ["building", "▥", "楼宇"],
    ];
    items.forEach(([id, i, n], j) => {
      text(i, 49 + j * 98, 802, 20, id === active ? C.green : "#a0aa94", 500, "center");
      text(n, 49 + j * 98, 824, 10, id === active ? C.green : C.muted, 500, "center");
    });
  }
  function doorArt(x = 85, y = 92, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#e6eedb";
    ctx.beginPath();
    ctx.ellipse(110, 93, 106, 79, 0, 0, Math.PI * 2);
    ctx.fill();
    rr(66, 17, 94, 129, 12, "#cbdcbe");
    rr(59, 9, 94, 129, 12, "#fbfdf5");
    rr(68, 18, 76, 111, 7, "#e0ead2");
    rr(84, 41, 44, 22, 5, "#638257");
    text("ROOM", 106, 56, 10, "#fbfdf4", 500, "center");
    rr(128, 80, 4, 13, 2, "#8b9d77");
    ctx.setLineDash([4, 5]);
    line(20, 148, 85, 125, "#90a77b", 3);
    ctx.setLineDash([]);
    dot(170, 115, 27, C.green);
    ctx.strokeStyle = "#fffef6";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(159, 115);
    ctx.lineTo(167, 122);
    ctx.lineTo(181, 106);
    ctx.stroke();
    dot(29, 34, 4, "#ccdbba");
    dot(201, 42, 3, "#ccdbba");
    ctx.restore();
  }
  function map(floor, x, y, w, h, route = D.route, dimensional = false) {
    const f = D.floors[floor - 1],
      b = f.building;
    ctx.save();
    rr(x, y, w, h, 18, "#eaf0e2");
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.clip();
    const pad = 22,
      scale = Math.min(
        (w - pad * 2) / (b.bounds.maxX - b.bounds.minX),
        (h - 52) / (b.bounds.maxZ - b.bounds.minZ),
      );
    const mx = (b.bounds.maxX + b.bounds.minX) / 2,
      mz = (b.bounds.maxZ + b.bounds.minZ) / 2;
    const p = (a, z) => ({
      x: x + w / 2 + (a - mx) * scale,
      y: y + h / 2 + (z - mz) * scale,
    });
    ctx.strokeStyle = "#dde7d4";
    ctx.lineWidth = 0.6;
    for (let xx = x; xx < x + w; xx += 20) {
      line(xx, y, xx, y + h, "#e0e9d7", 0.6);
    }
    for (let yy = y; yy < y + h; yy += 20) {
      line(x, yy, x + w, yy, "#e0e9d7", 0.6);
    }
    for (const c of b.corridors) {
      const q = p(c.x, c.z);
      rr(
        q.x - (c.width * scale) / 2,
        q.y - (c.depth * scale) / 2,
        c.width * scale,
        c.depth * scale,
        0,
        "#e6ddc8",
      );
    }
    for (const r of f.rooms) {
      const q = p(r.x, r.z),
        rw = r.width * scale,
        rh = r.depth * scale;
      if (dimensional) rr(q.x - rw / 2 + 1, q.y - rh / 2 + 4, rw, rh, 0, "#b8c8ae");
      rr(
        q.x - rw / 2,
        q.y - rh / 2,
        rw,
        rh,
        0,
        r.id === "6207" ? "#d9ba8c" : r.zone === "east" ? "#bfd7c5" : "#d1ddbf",
        "#f1f5e9",
      );
    }
    for (const a of f.facilities) {
      const q = p(a.x, a.z);
      rr(
        q.x - (a.width * scale) / 2,
        q.y - (a.depth * scale) / 2,
        a.width * scale,
        a.depth * scale,
        0,
        a.kind === "lift" ? "#9bb7ac" : "#c2cdb7",
      );
      if (a.navigationDisabled) {
        line(q.x - 3, q.y - 3, q.x + 3, q.y + 3, "#a08055", 1);
        line(q.x + 3, q.y - 3, q.x - 3, q.y + 3, "#a08055", 1);
      }
    }
    const seg = route?.segments.find((s) => s.floor === floor);
    if (seg) {
      ctx.beginPath();
      for (const [i, point] of seg.points.entries()) {
        const q = p(point.x, point.z);
        if (i) ctx.lineTo(q.x, q.y);
        else ctx.moveTo(q.x, q.y);
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = C.green;
      ctx.lineJoin = "round";
      ctx.stroke();
      const a = p(seg.points[0].x, seg.points[0].z),
        z = p(seg.points.at(-1).x, seg.points.at(-1).z);
      dot(a.x, a.y, 5, C.paper);
      dot(a.x, a.y, 3, C.green);
      dot(z.x, z.y, 5, "#bc9060");
    }
    pill(`${floor}F · ${floor === 1 ? "一楼" : "二楼"}`, x + 12, y + 12, 83);
    text("西区", x + 34, y + h - 16, 10, "#82996a");
    text("东区", x + w - 32, y + h - 16, 10, "#6e9d80", 400, "right");
    ctx.restore();
  }
  function routeTitle(title = "路线指引") {
    status(title);
    text("YOUR NEXT STEP", 24, 112, 10, "#718666", 500);
    pill("手动确认", 285, 95, 80);
    text("这条路，心里有数。", 24, 149, 25, C.ink, 600);
    text("东6207", 24, 185, 20, C.ink, 600);
    text("报告厅", 111, 184, 14);
    text("2F · 东区", 365, 184, 12, C.muted, 400, "right");
  }
  function timeline(y = 493, which = D.route, floor = 1) {
    const transfer = which.transitions[0];
    line(43, y + 5, 43, y + 141, "#cfdcc4", 2);
    dot(43, y + 7, 5, C.green);
    text(
      which.crossFloor ? "1F · 主入口（人工智能学院）" : "2F · 中央门厅",
      62,
      y + 12,
      13,
    );
    rr(29, y + 31, 332, 49, 12, floor === 1 ? "#edf3e5" : "#f8faf3");
    pill(which.crossFloor ? "1F" : "2F", 32, y + 41, 38);
    text(transfer ? `前往${transfer.name}` : "前往东6207门口", 83, y + 51, 13);
    if (transfer) {
      text("↓", 43, y + 104, 18, "#6f8d5b", 500, "center");
      text(
        `${transfer.name} · ${transfer.kind === "lift" ? "乘至" : "上至"} 2F`,
        65,
        y + 101,
        12,
        "#6f865b",
      );
      text("到达后手动确认楼层", 65, y + 121, 10, C.muted);
    }
    dot(43, y + 145, 5, "#b78d57");
    text("2F · 东6207 报告厅", 62, y + 150, 13);
  }
  function draw(canvas, id) {
    ctx = canvas.getContext("2d");
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 390, 844);
    rr(0, 0, 390, 844, 0, C.bg);
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    const rt = id === "lift" ? D.lift : id === "local" ? D.local : D.route;
    if (["home", "floor2"].includes(id)) {
      status("双理楼");
      text("知楼", 24, 112, 25, C.ink, 600);
      text("INDOOR PATH", 82, 111, 9, C.muted, 500);
      pill("1–2F 导览", 280, 94, 85);
      rr(24, 136, 342, 48, 14, C.paper, C.line);
      text("⌕", 41, 166, 24, "#7c9471");
      text("搜索教室、办公室、公共空间", 72, 166, 13, C.muted);
      map(id === "home" ? 1 : 2, 16, 209, 358, 335, null, id === "floor2");
      pill(id === "home" ? "1F" : "2F", 305, 494, 51);
      text("选一个目的地，开始这一段路。", 24, 579, 18, C.ink, 500);
      rr(24, 602, 342, 81, 18, C.paper, C.line);
      pill("2F · 东区", 39, 616, 76);
      text("东6207 · 报告厅", 39, 665, 18, C.ink, 500);
      text("↗", 340, 649, 22, C.green, 400, "right");
      text("依据现场平面图重建 · 手势操作地图", 24, 716, 11, C.muted);
      nav();
    } else if (id === "search" || id === "empty") {
      status("寻找目的地");
      heading(
        "FIND YOUR ROOM",
        "这一站，去哪里？",
        "搜索房号或名称，找到对应的分区与楼层。",
      );
      rr(24, 210, 342, 48, 14, C.paper, C.line);
      text("⌕", 41, 241, 23, "#829578");
      text(id === "empty" ? "不存在的房间" : "报告厅", 72, 239, 14);
      text("清除", 345, 239, 11, C.muted, 400, "right");
      pill("全部楼层", 24, 278, 84);
      pill("一楼", 118, 278, 60);
      pill("二楼", 188, 278, 60);
      pill("全部分区", 24, 315, 84);
      pill("西区", 118, 315, 60);
      pill("东区", 188, 315, 60);
      if (id === "search") {
        text("搜索结果", 24, 383, 13, C.muted);
        text("2 个地点", 365, 383, 11, C.muted, 400, "right");
        ["东6110", "东6207"].forEach((code, j) => {
          rr(24, 402 + j * 100, 342, 84, 18, C.paper, C.line);
          rr(39, 418 + j * 100, 48, 51, 12, "#e6efde");
          text("东", 63, 451 + j * 100, 20, C.green, 500, "center");
          text(code, 103, 435 + j * 100, 18, C.ink, 600);
          text(`${j + 1}F · 东区 · 报告厅`, 103, 461 + j * 100, 12, C.muted);
          text("›", 343, 451 + j * 100, 24, C.green);
        });
        nav("search");
      } else {
        rr(24, 392, 342, 299, 20, C.paper, C.line);
        rr(153, 423, 84, 84, 25, C.light);
        text("⌕", 195, 478, 43, "#8fa67c", 400, "center");
        text("没有找到对应房间", 195, 545, 20, C.ink, 600, "center");
        wrap(
          "试试门牌上的数字，或换一个名称。当前关键词与筛选已保留。",
          53,
          576,
          285,
          13,
        );
        button("清除关键词与筛选", 622, "secondary", 44, 302);
        nav("search");
      }
    } else if (id === "detail") {
      status("房间详情");
      heading("YOUR DESTINATION", "东6207", "报告厅 · 二楼东区");
      map(2, 24, 205, 342, 237, null);
      rr(24, 466, 342, 145, 18, C.paper, C.line);
      [
        ["楼层与分区", "2F · 东区"],
        ["房间用途", "报告厅"],
        ["图载面积", `${room.area.toFixed(2)} m²`],
      ].forEach(([k, v], i) => {
        text(k, 44, 497 + i * 41, 12, C.muted);
        text(v, 345, 497 + i * 41, 14, C.ink, 500, "right");
      });
      text("用途与面积据平面图记录，现场门牌请再次核对。", 24, 643, 11, C.muted);
      button("导航去这里 · 确认出发位置", 691);
      text("设为起点", 195, 777, 13, C.green, 500, "center");
    } else if (id === "origin" || id === "wifi") {
      status("确认我的位置");
      heading(
        "START FROM HERE",
        "先确认，你在哪里。",
        "起点需要对照现场，地图不会追踪实时位置。",
      );
      rr(24, 211, 342, 54, 14, "#e8efdf");
      text("目的地保留", 41, 233, 10, C.muted);
      text("2F · 东6207 报告厅", 41, 252, 13, C.green, 500);
      if (id === "origin") {
        pill("一楼", 24, 288, 68);
        pill("二楼", 102, 288, 68);
        [
          ["主入口（人工智能学院）", "1F · 连接区域", true],
          ["中央门厅", "1F · 连接区域", false],
          ["西端楼梯口", "1F · 西区", false],
        ].forEach(([t, s, sel], i) => {
          rr(
            24,
            334 + i * 89,
            342,
            74,
            17,
            sel ? "#e9f1df" : C.paper,
            sel ? "#a8bd97" : C.line,
          );
          dot(46, 371 + i * 89, 5, sel ? "#638957" : "#c3d0b5");
          text(t, 64, 365 + i * 89, 14, C.ink, 500);
          text(s, 64, 387 + i * 89, 11, C.muted);
          text(sel ? "●" : "○", 342, 380 + i * 89, 18, sel ? C.green : "#b7c8a7");
        });
        text("已选：1F 主入口（人工智能学院）", 24, 639, 12, C.green);
        button("确认此处为起点", 681);
        text("通过 Wi-Fi 采集接入点信息", 195, 772, 12, C.muted, 400, "center");
      } else {
        rr(24, 287, 342, 400, 20, C.paper, C.line);
        pill("现场采集", 44, 308, 80);
        text("实时查看当前 Wi-Fi", 44, 368, 20, C.ink, 600);
        wrap(
          "开始后约每 3 秒读取一次当前连接的接入点。这还不是自动定位。",
          44,
          400,
          298,
          13,
        );
        text("现场标注（由你填写）", 44, 467, 12, C.green);
        rr(44, 485, 144, 40, 10, C.light);
        text("选择楼层 ▾", 57, 511, 13);
        rr(199, 485, 144, 40, 10, C.light);
        text("选择分区 ▾", 212, 511, 13);
        button("开始实时读取 Wi-Fi", 548, "primary", 44, 302);
        rr(44, 617, 302, 46, 10, "#f3f0e4");
        text("位置尚未验证，请继续人工确认。", 58, 646, 12, "#92805a");
      }
    } else if (["route1", "route2", "local", "lift"].includes(id)) {
      routeTitle();
      const floor = id === "route1" || id === "lift" ? 1 : 2;
      rr(24, 208, 342, 39, 11, C.light);
      rr(28, 212, 167, 31, 8, C.paper);
      text("路线总览", 112, 233, 12, C.green, 500, "center");
      text("分步指引", 280, 233, 12, C.muted, 400, "center");
      map(floor, 16, 266, 358, 196, rt);
      rr(16, 478, 358, 333, 20, C.paper);
      timeline(502, rt, floor);
      text(
        rt.crossFloor ? "换层后请核对楼层，再手动继续。" : "同楼层路线 · 无需换层",
        40,
        688,
        11,
        C.muted,
      );
      button("开始分步查看  →", 714, "primary", 34, 322);
      text("已到门口？核对门牌", 195, 790, 12, C.green, 400, "center");
    } else if (["transfer", "laststep", "confirm"].includes(id)) {
      routeTitle("分步指引");
      const floor = id === "transfer" ? 1 : 2;
      map(floor, 16, 211, 358, 245, D.route);
      rr(16, 478, 358, 331, 20, C.paper);
      text(id === "transfer" ? "STEP 02" : "STEP 03", 34, 511, 11, C.green, 500);
      text(
        id === "transfer" ? "2 / 3 · 1F" : "3 / 3 · 2F",
        352,
        511,
        11,
        C.muted,
        400,
        "right",
      );
      rr(34, 529, 322, 4, 2, C.light);
      rr(34, 529, id === "transfer" ? 214 : 322, 4, 2, "#6f945d");
      text(id === "transfer" ? "上楼至 2F" : "前往东6207门口", 34, 578, 24, C.ink, 600);
      wrap(
        id === "transfer"
          ? `${D.route.transitions[0].name} · 核对楼层标识，到达二楼后再继续。地图不会自动推进。`
          : "东区 · 报告厅。沿本层绿色路线到门口，核对现场门牌。",
        34,
        610,
        310,
        13,
      );
      button(
        id === "transfer" ? "我已到 2F，继续" : "核对门牌，确认到达",
        695,
        "primary",
        34,
        322,
      );
      text("上一步", 50, 782, 12, C.green);
      text("回看整条路线", 340, 782, 12, C.green, 400, "right");
      if (id === "confirm") {
        rr(0, 0, 390, 844, 0, "#1b322773");
        rr(0, 390, 390, 454, 26, "#fcfdf7");
        rr(177, 402, 36, 3, 2, "#d5decc");
        text("最后一步 · 核对门牌", 24, 445, 11, "#7a906b");
        text("到门口了吗？", 24, 485, 25, C.ink, 600);
        rr(24, 510, 342, 122, 16, C.light);
        text("2F · 东区", 44, 537, 11, C.muted);
        text("东6207", 44, 577, 28, C.ink, 600);
        text("报告厅", 44, 608, 14, C.green);
        wrap(
          "请确认现场门牌与上方一致。点击后结束本次路线，由你确认到达。",
          24,
          661,
          337,
          13,
        );
        button("已核对门牌，结束路线", 718);
        text("还没到，继续查看路线", 195, 805, 13, C.green, 400, "center");
      }
    } else if (id === "done") {
      status("本次路线已完成");
      text("知楼", 24, 111, 18, C.ink, 600);
      text("INDOOR PATH", 77, 110, 8, C.muted, 500);
      doorArt(77, 122, 1.04);
      dot(132, 315, 3, "#6e945e");
      text("你已手动确认到达", 145, 320, 11, "#7c916c");
      text("找到这里了。", 195, 363, 29, C.ink, 600, "center");
      text("这一段路，已经完成。", 195, 392, 13, C.muted, 400, "center");
      text("下一站，也可以从知楼开始。", 195, 414, 13, C.muted, 400, "center");
      rr(24, 444, 342, 230, 18, C.paper, C.line);
      text("本次目的地", 43, 473, 11, C.muted);
      text("2F · 东区", 346, 473, 11, C.green, 400, "right");
      text("东6207", 43, 513, 26, C.ink, 600);
      text("报告厅", 43, 540, 14, C.green);
      ctx.setLineDash([4, 4]);
      line(43, 562, 346, 562, C.line);
      ctx.setLineDash([]);
      dot(49, 587, 4, "#83a268");
      text("从 1F 出发", 64, 582, 10, C.muted);
      text("主入口（人工智能学院）", 64, 602, 13);
      line(43, 622, 346, 622);
      text("回看本次路线", 43, 651, 12, C.green);
      text("↗", 346, 651, 16, C.green, 400, "right");
      button("寻找下一个房间  →", 696);
      button("返回楼层首页", 757, "secondary");
    } else if (id === "unavailable") {
      status("路线指引");
      heading(
        "LET’S FIND ANOTHER WAY",
        "这条路线暂时走不通",
        "已保留起点与目的地，不会生成穿过禁用通道的路线。",
      );
      rr(24, 231, 342, 423, 22, C.paper, C.line);
      rr(149, 258, 92, 84, 25, C.light);
      text("◇", 195, 312, 42, "#92a57e", 400, "center");
      text("当前方式没有可用连接", 195, 383, 19, C.ink, 600, "center");
      wrap("可以换一种换层方式，或重新对照现场选择出发位置。", 51, 417, 285, 13);
      rr(44, 478, 302, 82, 14, "#edf3e5");
      text("保留的目的地", 60, 502, 11, C.muted);
      text("2F · 东6207 报告厅", 60, 537, 16, C.green, 500);
      button("试试电梯方案", 583, "primary", 44, 302);
      button("重新选择起点", 681, "secondary");
      text("重新检查路线", 195, 783, 13, C.green, 400, "center");
    } else if (id === "building") {
      status("楼宇信息");
      heading(
        "KNOW THE BUILDING",
        "先读懂这栋楼。",
        "从分区到房间，让每一段路线有据可循。",
      );
      rr(24, 211, 342, 147, 20, "#e5eddb");
      text("双理楼", 44, 254, 26, C.ink, 600);
      text("共 8 层 · 本期开放 1–2F", 44, 287, 13, C.green);
      text("53 个编号房间 / 8 处卫生间", 44, 325, 12, C.muted);
      [
        ["可用的换层方式", "西端楼梯、门厅弧形楼梯、中央电梯。"],
        ["通行限制", "东端楼梯全楼禁用导航；中部直楼梯一二楼连接禁用。模型保留供辨认。"],
        ["位置与地图", "起点、换层和到达均手动确认。尺寸未实测，无实时追踪。"],
      ].forEach(([t, v], i) => {
        const yy = 382 + i * 116;
        rr(24, yy, 342, 101, 16, C.paper, C.line);
        text(t, 42, yy + 29, 15, C.ink, 500);
        wrap(v, 42, yy + 54, 305, 12);
      });
      nav("building");
    }
  }
  const board = document.getElementById("board");
  screens.forEach(([id, title, group, copy], index) => {
    const f = document.createElement("figure");
    f.dataset.group = group;
    f.innerHTML = `<div class="screen-title"><b>${String(index + 1).padStart(2, "0")} / ${title}</b><span>${group === "finish" ? "完成流程" : "知楼"}</span></div><canvas width="780" height="1688" data-screen="${id}" role="img" aria-label="${title}" tabindex="0"></canvas><figcaption>${copy}</figcaption>`;
    board.append(f);
    const canvas = f.querySelector("canvas");
    draw(canvas, id);
    canvas.addEventListener("click", () => open(index));
    canvas.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open(index);
      }
    });
  });
  document.getElementById("exportScreens").addEventListener("click", () => {
    const images = [...document.querySelectorAll("canvas[data-screen]")].map((c) => ({
      name: c.dataset.screen,
      png: c.toDataURL("image/png"),
    }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(images)], { type: "application/json" }),
    );
    a.download = "indoorpath-canvas-screens.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const viewer = document.getElementById("viewer"),
    focus = document.getElementById("focusCanvas");
  let index = 0,
    lastFocus;
  function open(i) {
    lastFocus = document.activeElement;
    index = i;
    viewer.hidden = false;
    draw(focus, screens[i][0]);
    viewer.querySelector("button").focus();
  }
  function close() {
    viewer.hidden = true;
    lastFocus?.focus();
  }
  viewer.querySelector("button").addEventListener("click", close);
  viewer.addEventListener("click", (e) => {
    if (e.target === viewer) close();
  });
  focus.addEventListener("click", (e) => {
    const r = focus.getBoundingClientRect(),
      yy = ((e.clientY - r.top) * 844) / r.height;
    if (yy < 85) index = Math.max(0, index - 1);
    else if (yy > 680) {
      const next = {
        0: 2,
        1: 2,
        2: 3,
        3: 4,
        4: 6,
        5: 4,
        6: 10,
        7: 10,
        8: 11,
        9: 10,
        10: 11,
        11: 12,
        12: 13,
        13: 2,
        14: 2,
        15: 9,
        16: 0,
      };
      index = next[index] ?? 0;
    }
    draw(focus, screens[index][0]);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  document.querySelectorAll("[data-filter]").forEach((button) =>
    button.addEventListener("click", () => {
      document
        .querySelectorAll("[data-filter]")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      document
        .querySelectorAll("figure")
        .forEach(
          (f) =>
            (f.hidden =
              button.dataset.filter !== "all" &&
              f.dataset.group !== button.dataset.filter),
        );
    }),
  );
})();
