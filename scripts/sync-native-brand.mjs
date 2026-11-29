// Capacitor recreates its platform scaffolds. Install the canonical brand whenever it copies the app.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const platform = process.env.CAPACITOR_PLATFORM_NAME;
if (platform === "android" || platform === "ios") {
  const require = createRequire(import.meta.url);
  const cli = require.resolve("@tauri-apps/cli/tauri.js");
  const output = await mkdtemp(join(tmpdir(), "breezze-icons-"));
  try {
    execFileSync(process.execPath,[cli,"icon","public/brand/breezze-app-icon.svg","--ios-color","#000000","-o",output],{stdio:"pipe"});
    const symbol = await readFile("public/brand/breezze-symbol-white.svg","utf8");
    if (platform === "ios") {
      const root = "ios/App/App";
      const marks = root+"/Assets.xcassets/BreezzeLaunchMark.imageset";
      await mkdir(marks,{recursive:true});
      await cp(join(output,"ios/AppIcon-512@2x.png"),root+"/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png");
      // Xcode's SVG importer supports explicit fills across all supported SDKs.
      await writeFile(join(marks,"mark.svg"),symbol.replaceAll('fill="currentColor"','fill="#FFFFFF"'));
      await writeFile(join(marks,"Contents.json"),JSON.stringify({
        images:[{idiom:"universal",filename:"mark.svg"}],info:{author:"xcode",version:1},
        properties:{"preserves-vector-representation":true}
      },null,2));
      await cp("native/LaunchScreen.storyboard",root+"/Base.lproj/LaunchScreen.storyboard");
    } else {
      const res = "android/app/src/main/res";
      await cp(join(output,"android"),res,{recursive:true});
      const paths = [...symbol.matchAll(/<path d="([^"]+)"/g)].map(([,path])=>
        '<path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="'+path+'"/>');
      if (!paths.length) throw new Error("Missing paths in the Breezze launch mark");
      // A padded 288dp splash drawable keeps the standalone 42x69dp mark inside Android's icon mask.
      const vector = '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="288dp" android:height="288dp" android:viewportWidth="288" android:viewportHeight="288">'+
        '<group android:translateX="123" android:translateY="109.5" android:scaleX=".19" android:scaleY=".19">'+paths.join("")+'</group></vector>';
      await writeFile(join(res,"drawable/breezze_launch_mark.xml"),vector);
      const styleFile = join(res,"values/styles.xml");
      const styles = await readFile(styleFile,"utf8");
      const launch = /(<style name="AppTheme.NoActionBarLaunch"[^>]*>)[\s\S]*?(<\/style>)/;
      if (!launch.test(styles)) throw new Error("Breezze launch theme missing in Android");
      await writeFile(styleFile,styles.replace(launch,'$1\n        <item name="windowSplashScreenBackground">@android:color/black</item>\n        <item name="windowSplashScreenAnimatedIcon">@drawable/breezze_launch_mark</item>\n        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>\n    $2'));
    }
  } finally {
    await rm(output,{force:true,recursive:true});
  }
}
