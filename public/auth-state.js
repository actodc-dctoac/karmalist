(() => {
    const authNavigation = document.querySelector("[data-auth-nav]");
    if (!authNavigation) {
        return;
    }

    function createLink(href, label) {
        const link = document.createElement("a");
        link.href = href;
        link.textContent = label;
        return link;
    }

    function renderLoggedOut() {
        authNavigation.replaceChildren(
            createLink("login.html", "Log in"),
            document.createTextNode(" "),
            createLink("signup.html", "Sign up")
        );
    }

    function renderLoggedIn(username) {
        const identity = document.createElement("span");
        identity.textContent = `Signed in as ${username}`;

        const logoutButton = document.createElement("button");
        logoutButton.type = "button";
        logoutButton.textContent = "Log out";
        logoutButton.addEventListener("click", async () => {
            logoutButton.disabled = true;
            try {
                const response = await fetch("/api/logout", { method: "POST" });
                const result = await response.json();
                if (!response.ok) {
                    throw new Error(result.error || "Unable to log out.");
                }
                window.location.reload();
            } catch (error) {
                logoutButton.disabled = false;
                let status = authNavigation.querySelector("[data-auth-status]");
                if (!status) {
                    status = document.createElement("span");
                    status.dataset.authStatus = "";
                    authNavigation.append(document.createTextNode(" "), status);
                }
                status.textContent = error instanceof Error ? error.message : "Unable to log out.";
            }
        });

        authNavigation.replaceChildren(
            identity,
            document.createTextNode(" "),
            logoutButton
        );
    }

    async function loadAuthState() {
        try {
            const response = await fetch("/api/session", { credentials: "same-origin" });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || "Unable to load account status.");
            }

            if (result.authenticated && typeof result.username === "string") {
                renderLoggedIn(result.username);
            } else {
                renderLoggedOut();
            }
        } catch (error) {
            authNavigation.textContent = error instanceof Error
                ? error.message
                : "Unable to load account status.";
        }
    }

    loadAuthState();
})();
