const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Patches react-native-webview's RNCWebView.java during `expo prebuild` so an active
 * WebRTC call keeps running when the user switches to another app or the screen sleeps.
 */
function patchRncWebViewJava(source) {
  if (source.includes("keepAliveInBackground")) {
    return { content: source, changed: false };
  }

  let updated = source;

  const constructorAnchor = "public RNCWebView(ThemedReactContext reactContext) {";
  if (!updated.includes(constructorAnchor)) {
    throw new Error("Could not find RNCWebView constructor anchor in RNCWebView.java");
  }
  updated = updated.replace(
    constructorAnchor,
    `public static volatile boolean keepAliveInBackground = false;\n\n    ${constructorAnchor}`
  );

  const filterAnchor = "progressChangedFilter = new ProgressChangedFilter();";
  if (!updated.includes(filterAnchor)) {
    throw new Error("Could not find progressChangedFilter anchor in RNCWebView.java");
  }
  updated = updated.replace(
    filterAnchor,
    `${filterAnchor}
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }`
  );

  const hostPauseAnchor =
    "@Override\n    public void onHostPause() {\n        // do nothing\n    }";
  const hostPauseAnchorCRLF =
    "@Override\r\n    public void onHostPause() {\r\n        // do nothing\r\n    }";

  const hookMethods = `

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        if (keepAliveInBackground && visibility != View.VISIBLE) {
            super.onWindowVisibilityChanged(View.VISIBLE);
            return;
        }
        super.onWindowVisibilityChanged(visibility);
    }

    @Override
    public void onPause() {
        if (keepAliveInBackground) {
            return;
        }
        super.onPause();
    }`;

  if (updated.includes(hostPauseAnchor)) {
    updated = updated.replace(hostPauseAnchor, hostPauseAnchor + hookMethods);
  } else if (updated.includes(hostPauseAnchorCRLF)) {
    updated = updated.replace(
      hostPauseAnchorCRLF,
      hostPauseAnchorCRLF + hookMethods.replace(/\n/g, "\r\n")
    );
  } else {
    throw new Error("Could not find onHostPause anchor in RNCWebView.java");
  }

  return { content: updated, changed: true };
}

function withBackgroundCallWebView(config) {
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      const targetPath = path.join(
        cfg.modRequest.projectRoot,
        "node_modules",
        "react-native-webview",
        "android",
        "src",
        "main",
        "java",
        "com",
        "reactnativecommunity",
        "webview",
        "RNCWebView.java"
      );

      if (!fs.existsSync(targetPath)) {
        return cfg;
      }

      const current = fs.readFileSync(targetPath, "utf8");
      const result = patchRncWebViewJava(current);
      if (result.changed) {
        fs.writeFileSync(targetPath, result.content, "utf8");
      }
      return cfg;
    },
  ]);
}

withBackgroundCallWebView.patchRncWebViewJava = patchRncWebViewJava;
module.exports = withBackgroundCallWebView;
