document.querySelectorAll("[data-auth-action]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const status = form.querySelector("[data-auth-status]");
        const submitButton = form.querySelector('button[type="submit"]');
        const credentials = Object.fromEntries(new FormData(form).entries());

        submitButton.disabled = true;
        status.textContent = "";

        try {
            const response = await fetch(form.dataset.authAction, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(credentials)
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || "Unable to submit the form.");
            }

            status.textContent = form.dataset.authAction === "/api/signup"
                ? "Account created. You can now log in."
                : "Login successful.";
            if (form.dataset.authAction === "/api/signup") {
                form.reset();
            } else {
                window.location.assign("home.html");
            }
        } catch (error) {
            status.textContent = error instanceof Error ? error.message : "Unable to submit the form.";
        } finally {
            submitButton.disabled = false;
        }
    });
});
