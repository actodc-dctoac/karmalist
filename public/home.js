document.querySelectorAll("[data-auth-page]").forEach((button) => {
    button.addEventListener("click", () => {
        window.location.assign(button.dataset.authPage);
    });
});
