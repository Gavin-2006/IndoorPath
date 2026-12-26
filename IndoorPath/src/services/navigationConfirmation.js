function showConfirmation(options, onConfirm) {
  uni.showModal({
    ...options,
    success({ confirm }) {
      if (confirm) onConfirm();
    },
  });
}

export function confirmDestination(room, onConfirm) {
  showConfirmation(
    {
      title: "要去这里吗？",
      content: `${room.code}（${room.floor}F · ${room.zoneName}）`,
      cancelText: "取消",
      confirmText: "确认",
      confirmColor: "#963f2c",
    },
    onConfirm,
  );
}

export function confirmNavigationEnd(room, onConfirm) {
  showConfirmation(
    {
      title: "结束导航？",
      content: `去 ${room.code} 的路线会关闭，地图会保留你确认过的位置。`,
      cancelText: "继续导航",
      confirmText: "结束导航",
      confirmColor: "#8b372d",
    },
    onConfirm,
  );
}

export function confirmHistoryClear(onConfirm) {
  showConfirmation(
    {
      title: "清空导航记录？",
      content: "这台设备上保存的路线都会删除。正在用的导航可以继续。",
      cancelText: "取消",
      confirmText: "清空记录",
      confirmColor: "#8b372d",
    },
    onConfirm,
  );
}
