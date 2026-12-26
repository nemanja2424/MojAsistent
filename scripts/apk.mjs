// Pravi potpisan APK: `npm run apk`. Treba samo kad se menja nešto u folderima android i mobile, ili u capacitor.config.json.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const env = {
  ...process.env,
  JAVA_HOME: process.env.ANDROID_JAVA_HOME ?? "C:\\Program Files\\Android\\Android Studio\\jbr",
  ANDROID_HOME: process.env.ANDROID_HOME ?? path.join(homedir(), "AppData", "Local", "Android", "Sdk"),
};
if (!existsSync(path.join(homedir(), ".mojasistent", "android", "kljuc.properties"))) {
  console.error("Nema ključa za potpis u folderu .mojasistent/android. Vrati ga iz rezervne kopije.");
  process.exit(1);
}

const run = (command, cwd) => {
  const { status } = spawnSync(command, { cwd, env, shell: true, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};
run("npx cap sync android", ".");
run(process.platform === "win32" ? ".\\gradlew.bat assembleRelease --console=plain" : "./gradlew assembleRelease --console=plain", "android");

const apk = path.resolve("android", "MojAsistent.apk");
copyFileSync(path.join("android", "app", "build", "outputs", "apk", "release", "app-release.apk"), apk);
console.log(`\nGotovo: ${apk}`);
