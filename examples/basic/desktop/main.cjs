// Lynxtron host for the notes example on macOS and Windows. It opens the same main.lynx.bundle
// that Lynx Explorer opens on iOS and Android; Lynx's Clay renderer draws it.

const path = require("node:path");

const { app, LynxWindow } = require("@lynx-js/lynxtron");

function openNotes() {
  const window = new LynxWindow({
    // Phone-sized, and short enough to fit a 1024 x 768 screen with its title bar and taskbar.
    width: 390,
    height: 680,
    useContentSize: true,
    title: "lynx-pawprint notes",
  });

  window.show();
  window.loadFile(path.join(__dirname, "..", "dist", "main.lynx.bundle"));
}

app
  .whenReady()
  .then(openNotes)
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });

app.on("window-all-closed", () => app.quit());
