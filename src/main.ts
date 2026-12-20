// The backend services are generated from the Go code by `mygo generate`.
import { SettingsService } from "./mygo";

// Exercise the IPC pipeline until the editor UI lands.
const settings = await SettingsService.load();
console.log("settings", settings, "at", SettingsService.path());
