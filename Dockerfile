# Leviticus Labs image: Node 24 (Harness runs on it) plus the Linux versions of the tools common Claude
# Code skills call. Tools that sign in to the user's accounts (Gmail/Drive gws, Gemini, browser-use on their
# browser, Stripe/Apify) are deliberately not here: the agent has a shell in this container and its prompts
# go to the model providers.
# Harness itself is not baked in: it lives in the dsh-npm volume (see container.sh).
FROM node:24-bookworm

# ffmpeg: eyes, yt-dlp, remotion and hyperframes renders. (python3, git, curl come with the base image.)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3-venv && rm -rf /var/lib/apt/lists/*

# Python tools.
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /uvx /usr/local/bin/
ENV UV_TOOL_DIR=/opt/uv/tools UV_TOOL_BIN_DIR=/opt/uv/bin UV_PYTHON_INSTALL_DIR=/opt/uv/python
RUN uv tool install yt-dlp \
 && uv tool install agent-reach --from https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip \
 && uv tool install claude-eyes --from git+https://github.com/moritzkremb/claude-eyes \
 && uv tool install skillspector --from git+https://github.com/NVIDIA/skillspector.git

# Node tools in their own prefix: /usr/local/lib/node_modules is covered by the dsh-npm volume at run time.
ENV NPM_CONFIG_PREFIX=/opt/npm
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
# Chromium from the playwright version playwright-cli ships with, so the browser build matches.
RUN npm i -g @playwright/cli rea-agents \
 && node /opt/npm/lib/node_modules/@playwright/cli/node_modules/playwright/cli.js install --with-deps chromium

# Craft Anything (reverse engineering, MCP server), Linux build.
ARG CRAFT=0.6.1
RUN curl -fsSL https://github.com/storytold/craft-anything/releases/download/v${CRAFT}/craft-anything-${CRAFT}-linux-x86_64.tar.gz \
  | tar -xz -C /opt && ln -s /opt/craft-anything-${CRAFT}-linux-x86_64/bin/craft-anything-cli /usr/local/bin/craft-anything \
 && craft-anything --version
# (the plain craft-anything binary is the desktop app and needs a display; the -cli one runs headless, MCP included)

# NPM_CONFIG_PREFIX is reset at run time (container.sh) so Harness's own npm keeps using the volume.
ENV PATH=/root/.dsh/bin:/opt/npm/bin:/opt/uv/bin:$PATH
