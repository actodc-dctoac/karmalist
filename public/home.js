document.querySelectorAll("[data-auth-page]").forEach((button) => {
    button.addEventListener("click", () => {
        window.location.assign(button.dataset.authPage);
    });
});

const MAX_IMAGE_SIZE = 1200;
const LISTING_PREFIX = "#listing-";

const priceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});


const DEFAULT_POSTS = [
  {
    id: "s1",
    title: "1999 Saturn: Used",
    image: "https://file.kelleybluebookimages.com/kbb/base/house/1999/1999-Saturn-S-Series-FrontSide_SNSC2991_505x370.jpg?*",
    price: 20000,
    description: "Used 1999 Saturn. Contact the seller for details.",
  },
  {
    id: "s2",
    title: "2006 Altima: Used",
    image: "https://bringatrailer.com/wp-content/uploads/2024/09/2006_nissan_altima_img_0292-98357.jpg?*",
    price: 20000,
    description: "Used 2006 Nissan Altima. Contact the seller for details.",
  },
];



async function loadPosts() {
  try {
    const response = await fetch("/api/posts", { credentials: "same-origin" });
    if (!response.ok) return [];
    const stored = await response.json();
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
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

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeField(labelText, control) {
  const label = el("label", "post-field");
  label.append(el("span", "", labelText), control);
  return label;
}

function formatPrice(price) {
  return typeof price === "number" ? priceFormatter.format(price) : null;
}



function createPost(data) {
  const link = document.createElement("a");
  link.href = LISTING_PREFIX + encodeURIComponent(data.id);
  link.className = "post-link";

  const listing = document.createElement("section");
  listing.setAttribute("name", "listing");

  const heading = data.title || data.description || "Untitled listing";

  const title = document.createElement("h3");
  title.style.fontSize = "30px";
  title.style.marginLeft = "120px";
  title.textContent = heading;

  const price = el("p", "listing-price", formatPrice(data.price) || "Price not listed");

  const img = document.createElement("img");
  img.src = data.image;
  img.alt = heading;

  listing.append(title, price, img);
  if (data.author) listing.append(el("p", "listing-author", `Posted by ${data.author}`));
  link.appendChild(listing);
  return link;
}



function buildCheckout(post, onBack) {
  const card = el("div", "listing-card checkout-card");
  card.hidden = true;

  const inputs = {};
  const makeInput = (key, placeholder, maxLength, inputMode = "numeric") => {
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.maxLength = maxLength;
    input.inputMode = inputMode;
    
    input.autocomplete = "off";
    inputs[key] = input;
    return input;
  };

  const nameInput = makeInput("name", "Name on card", 60, "text");
  const numberInput = makeInput("number", "1234 5678 9012 3456", 23);
  const expiryInput = makeInput("expiry", "MM/YY", 5);
  const cvcInput = makeInput("cvc", "123", 4);
  const zipInput = makeInput("zip", "12345", 10);

  numberInput.addEventListener("input", () => {
    const digits = numberInput.value.replace(/\D/g, "").slice(0, 19);
    numberInput.value = digits.replace(/(.{4})(?=.)/g, "$1 ");
  });
  expiryInput.addEventListener("input", () => {
    const digits = expiryInput.value.replace(/\D/g, "").slice(0, 4);
    expiryInput.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  });
  cvcInput.addEventListener("input", () => {
    cvcInput.value = cvcInput.value.replace(/\D/g, "").slice(0, 4);
  });

  const error = el("p", "post-error");
  error.setAttribute("role", "alert");

  const payBtn = el("button", "pay-button", `Pay ${formatPrice(post.price)}`);
  payBtn.type = "submit";

  const form = document.createElement("form");
  form.noValidate = true;
  form.autocomplete = "off";

  const row = el("div", "checkout-row");
  row.append(
    makeField("Expires", expiryInput),
    makeField("CVC", cvcInput),
    makeField("ZIP code", zipInput)
  );

  form.append(
    makeField("Name on card", nameInput),
    makeField("Card number", numberInput),
    row,
    error,
    payBtn
  );

  card.append(
    el("h2", "", "Checkout"),
    el(
      "p",
      "demo-note",
      "This is a demo checkout. Nothing is charged and nothing you type is saved. Please don't enter real card details."
    ),
    el("p", "checkout-summary", `${post.title || "Item"}: ${formatPrice(post.price)}`),
    form
  );

  function validate() {
    if (!nameInput.value.trim()) return "Enter the name on the card.";
    const cardDigits = numberInput.value.replace(/\D/g, "");
    if (cardDigits.length < 13 || cardDigits.length > 19) return "Enter a valid card number.";
    const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiryInput.value);
    if (!match) return "Enter the expiry date as MM/YY.";
    const expiresAt = new Date(2000 + Number(match[2]), Number(match[1]), 1);
    if (expiresAt <= new Date()) return "That card has expired.";
    if (!/^\d{3,4}$/.test(cvcInput.value)) return "Enter the 3 or 4 digit CVC.";
    if (!/^\d{5}(-\d{4})?$/.test(zipInput.value.trim())) return "Enter a 5 digit ZIP code.";
    return "";
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      error.textContent = problem;
      return;
    }

    
    form.reset();

    const done = el("div", "checkout-done");
    done.append(
      el("h2", "", "Order placed (demo)"),
      el("p", "", `${post.title || "Item"}: ${formatPrice(post.price)}`),
      el("p", "", "No payment was processed and no card details were saved.")
    );
    const back = el("a", "", "\u2039 Back to all listings");
    back.href = "#";
    back.addEventListener("click", onBack);
    done.append(back);
    card.replaceChildren(done);
  });

  return card;
}



function renderListing(view, post) {
  if (!post) {
    document.title = "Listing not found | karmalist";
    const missing = el("div", "listing-card listing-missing");
    missing.append(
      el("h2", "", "We couldn't find that listing"),
      el("p", "", "It may have been removed, or it was posted from a different browser.")
    );
    view.replaceChildren(backLink(), missing);
    return;
  }

  const heading = post.title || post.description || "Untitled listing";
  document.title = `${heading} | karmalist`;

  const photoWrap = el("div", "listing-photo");
  const photo = document.createElement("img");
  photo.src = post.image;
  photo.alt = heading;
  photoWrap.append(photo);

  const summary = el("div", "listing-summary listing-card");
  summary.append(
    el("h1", "listing-title", heading),
    el("p", "price-label", "Price"),
    el("p", "price", formatPrice(post.price) || "Not listed")
  );

  if (post.createdAt) {
    const date = new Date(post.createdAt).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    summary.append(el("p", "listed-on", `Listed ${date}`));
  }

  let checkout = null;
  if (typeof post.price === "number") {
    checkout = buildCheckout(post, () => {});
    const buyBtn = el("button", "buy-button", "Buy It Now");
    buyBtn.type = "button";
    buyBtn.addEventListener("click", () => {
      checkout.hidden = false;
      checkout.scrollIntoView({ behavior: "smooth", block: "start" });
      const first = checkout.querySelector("input");
      if (first) first.focus({ preventScroll: true });
    });
    summary.append(buyBtn);
  }

  summary.append(el("p", "contact-note", "Seller contact info is in the item description below."));

  const description = el("div", "listing-description listing-card");
  description.append(
    el("h2", "", "Item description"),
    el("p", "description-text", post.description || "No description provided.")
  );
  if (post.author) description.append(el("p", "description-author", `Posted by ${post.author}`));

  const top = el("div", "listing-top");
  top.append(photoWrap, summary);

  view.replaceChildren(backLink(), top, description, buildComments(post.id));
  if (checkout) view.append(checkout);
}

function buildComments(postId) {
  const card = el("div", "listing-card listing-comments");
  const list = el("div", "comment-list");

  const form = document.createElement("form");
  form.className = "comment-form";
  const input = document.createElement("textarea");
  input.maxLength = 1000;
  input.placeholder = "Write a comment...";
  const error = el("p", "post-error");
  const submit = el("button", "", "Comment");
  submit.type = "submit";
  form.append(input, error, submit);

  card.append(el("h2", "", "Comments"), list, form);

  function addComment(comment) {
    const date = new Date(comment.createdAt).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const item = el("div", "comment");
    item.append(
      el("p", "comment-meta", `${comment.author} \u00b7 ${date}`),
      el("p", "comment-text", comment.text)
    );
    list.append(item);
  }

  fetch(`/api/comments?post=${encodeURIComponent(postId)}`, { credentials: "same-origin" })
    .then((response) => response.json())
    .then((comments) => {
      if (Array.isArray(comments)) comments.forEach(addComment);
    })
    .catch(() => {});

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) {
      error.textContent = "Write a comment first.";
      return;
    }

    submit.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, text }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to post the comment.");
      addComment(result);
      input.value = "";
    } catch (err) {
      error.textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  });

  return card;
}

function backLink() {
  const link = el("a", "back-link", "\u2039 Back to all listings");
  link.href = "#";
  return link;
}



async function buildApp() {
  const posts = await loadPosts();

  let currentUser = null;
  fetch("/api/session", { credentials: "same-origin" })
    .then((response) => response.json())
    .then((result) => {
      if (result.authenticated && typeof result.username === "string") currentUser = result.username;
    })
    .catch(() => {});

  const feed = document.getElementById("Home");
  const listingView = document.getElementById("listing-view");

  posts.forEach((data) => feed.appendChild(createPost(data)));
  DEFAULT_POSTS.forEach((data) => feed.appendChild(createPost(data)));

  function findListing(id) {
    return DEFAULT_POSTS.find((p) => p.id === id) || posts.find((p) => p.id === id) || null;
  }

  function route() {
    const hash = window.location.hash;
    if (hash.startsWith(LISTING_PREFIX)) {
      const id = decodeURIComponent(hash.slice(LISTING_PREFIX.length));
      renderListing(listingView, findListing(id));
      feed.hidden = true;
      listingView.hidden = false;
    } else {
      listingView.hidden = true;
      listingView.replaceChildren();
      feed.hidden = false;
      document.title = "karmalist";
    }
    window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", route);
  route();

  
  const openBtn = document.getElementById("new-post-button");

  const dialog = document.createElement("dialog");
  dialog.className = "post-dialog";

  const dialogTitle = document.createElement("h2");
  dialogTitle.textContent = "Create a post";

  const form = document.createElement("form");
  form.className = "post-form";

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";

  const previewBox = el("div", "post-preview");

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.maxLength = 80;
  titleInput.placeholder = "e.g. 2006 Nissan Altima: Used";

  const priceInput = document.createElement("input");
  priceInput.type = "number";
  priceInput.min = "0";
  priceInput.step = "0.01";
  priceInput.inputMode = "decimal";
  priceInput.placeholder = "20000";

  const descInput = document.createElement("textarea");
  descInput.placeholder = "Write a description... (Include your contact info!)";

  const error = el("p", "post-error");

  const cancelBtn = el("button", "", "Cancel");
  cancelBtn.type = "button";

  const submitBtn = el("button", "", "Post");
  submitBtn.type = "submit";

  const actions = el("div", "post-actions");
  actions.append(cancelBtn, submitBtn);

  form.append(
    makeField("Photo", fileInput),
    previewBox,
    makeField("Title", titleInput),
    makeField("Price (USD)", priceInput),
    makeField("Description", descInput),
    error,
    actions
  );
  dialog.append(dialogTitle, form);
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
    previewBox.replaceChildren(preview);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const file = fileInput.files[0];
    const postTitle = titleInput.value.trim();
    const description = descInput.value.trim();
    const priceText = priceInput.value.trim();
    const price = Number(priceText);

    if (!currentUser) {
      error.textContent = "Log in to create a post.";
      return;
    }

    if (!file || !postTitle || !description || priceText === "") {
      error.textContent = "Please add a photo, title, price, and description.";
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      error.textContent = "Enter a price of 0 or more.";
      return;
    }

    submitBtn.disabled = true;
    error.textContent = "";

    try {
      const image = await fileToDataUrl(file);
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: postTitle, price, description, image }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to create the post.");

      posts.unshift(data);
      feed.prepend(createPost(data));
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      submitBtn.disabled = false;
    }
  });
}

document.addEventListener("DOMContentLoaded", buildApp);
 
