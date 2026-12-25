import { mountConfigBuilder } from "../package/standalone.js";

const save = document.querySelector("#save");
const refuse = document.querySelector("#refuse");

const HOMES = {
  standalone: {
    finish: "export",
    fileActions: true,
    showName: true,
    brand: (element) => {
      element.textContent = "Holdfast Config Builder";
    },
  },
  dashboard: {
    finish: "save",
    fileActions: false,
    showName: false,
    brand: undefined,
    saveTarget: { title: "Save the draft", text: "The club keeps it until somebody needs it." },
    onSave: async () => {
      if (refuse.checked) throw new Error("Somebody else saved a newer version.");
      return { savedAt: new Date() };
    },
  },
};

const editor = mountConfigBuilder(document.querySelector("#editor"), HOMES.standalone);
save.addEventListener("click", () => editor.save());
for (const home of document.querySelectorAll("[name=home]")) {
  home.addEventListener("change", () => {
    editor.update(HOMES[home.value]);
    save.hidden = home.value !== "dashboard";
  });
}
