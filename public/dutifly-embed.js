// Install on the article page. The only message accepted is the frame's height.
window.addEventListener("message", function (event) {
  const data = event.data;
  if (
    data?.type !== "dutifly:resize" ||
    !Number.isFinite(data.height) ||
    data.height <= 0
  )
    return;
  for (const frame of document.querySelectorAll("iframe[data-dutifly-tool]")) {
    if (
      frame.contentWindow === event.source &&
      new URL(frame.src).origin === event.origin
    ) {
      frame.height = String(Math.ceil(data.height));
      break;
    }
  }
});
