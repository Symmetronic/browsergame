ARG NODE_VERSION="24"

FROM mcr.microsoft.com/devcontainers/typescript-node:${NODE_VERSION}

ARG USERNAME="node"

ENV USERNAME="${USERNAME}"
ENV CLAUDE_CONFIG_DIR="/home/${USERNAME}/.claude"
ENV DO_NOT_TRACK="1"
ENV NPM_REGISTRY="https://registry.npmjs.org/"

USER root

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    aggregate \
    chromium \
    dnsutils \
    iproute2 \
    ipset \
    iptables \
    jq \
  && rm -rf /var/lib/apt/lists/*

COPY scripts/init-firewall.sh /usr/local/bin/init-firewall.sh

RUN chmod 755 /usr/local/bin/init-firewall.sh \
  && rm -f "/etc/sudoers.d/${USERNAME}" \
  && echo "${USERNAME} ALL=(root) NOPASSWD: /usr/local/bin/init-firewall.sh" > /etc/sudoers.d/init-firewall \
  && chmod 0440 /etc/sudoers.d/init-firewall \
  && mkdir -p /workspace/node_modules \
  && chown "${USERNAME}:${USERNAME}" /workspace/node_modules

USER ${USERNAME}

RUN mkdir -p "$CLAUDE_CONFIG_DIR"
RUN npm install --global \
  "@anthropic-ai/claude-code@stable"
