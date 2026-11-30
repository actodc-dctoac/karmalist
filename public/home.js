document.querySelectorAll("[data-auth-page]").forEach((button) => {
    button.addEventListener("click", () => {
        window.location.assign(button.dataset.authPage);
    });
});
const STORAGE_KEY = "savedPosts";
const MAX_IMAGE_SIZE = 1200;
 
function loadPosts() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}
 
function savePosts(posts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
    return true;
  } catch {
    return false;
  }
}
 
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file is not a valid image."));
      img.onload = () => {
        const scale = Math.min(1, MAX_IMAGE_SIZE / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
 
function createPost(data) {
  const link = document.createElement("a");
  link.href = "placeholder";
  link.className = "post-link";
 
  const listing = document.createElement("section");
  listing.setAttribute("name", "listing");
 
  const title = document.createElement("h3");
  title.style.fontSize = "30px";
  title.style.marginLeft = "120px";
  title.textContent = data.description;
 
  const img = document.createElement("img");
  img.src = data.image;
  img.alt = data.description;
 
  listing.append(title, img);
  link.appendChild(listing);
  return link;
}
 
function getOrCreate(id, create) {
  const existing = document.getElementById(id);
  if (existing) return existing;
  const element = create();
  element.id = id;
  document.body.appendChild(element);
  return element;
}
 
function buildApp() {
  const posts = loadPosts();
 
  const feed = getOrCreate("Home", () => document.createElement("section"));
  posts.forEach((data) => feed.appendChild(createPost(data)));
 
  const openBtn = getOrCreate("new-post-button", () => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "New Post";
    return button;
  });
 
  const dialog = document.createElement("dialog");
  dialog.className = "post-dialog";
 
  const title = document.createElement("h2");
  title.textContent = "Create a post";
 
  const form = document.createElement("form");
  form.className = "post-form";
 
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
 
  const previewBox = document.createElement("div");
 
  const descInput = document.createElement("textarea");
  descInput.placeholder = "Write a description... (Include your contact info!)";
 
  const error = document.createElement("p");
 
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.textContent = "Cancel";
 
  const submitBtn = document.createElement("button");
  submitBtn.type = "submit";
  submitBtn.textContent = "Post";
 
  form.append(fileInput, previewBox, descInput, error, cancelBtn, submitBtn);
  dialog.append(title, form);
  document.body.appendChild(dialog);
 
  openBtn.addEventListener("click", (event) => {
    event.preventDefault();
    dialog.showModal();
  });
 
  cancelBtn.addEventListener("click", () => dialog.close());
 
  dialog.addEventListener("close", () => {
    form.reset();
    previewBox.replaceChildren();
    error.textContent = "";
  });
 
  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) {
      previewBox.replaceChildren();
      return;
    }
    const preview = document.createElement("img");
    preview.src = URL.createObjectURL(file);
    preview.alt = "Preview";
    preview.width = 200;
    previewBox.replaceChildren(preview);
  });
 
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
 
    const file = fileInput.files[0];
    const description = descInput.value.trim();
 
    if (!file || !description) {
      error.textContent = "Please choose an image and write a description.";
      return;
    }
 
    submitBtn.disabled = true;
    error.textContent = "";
 
    try {
      const image = await fileToDataUrl(file);
      const data = { image, description, createdAt: Date.now() };
 
      posts.unshift(data);
      if (!savePosts(posts)) {
        posts.shift();
        error.textContent = "Storage is full. Delete some saved posts and try again.";
        return;
      }
 
      const firstSaved = feed.querySelector(":scope > .post-link");
      feed.insertBefore(createPost(data), firstSaved);
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      submitBtn.disabled = false;
    }
  });
}
 
document.addEventListener("DOMContentLoaded", buildApp);
