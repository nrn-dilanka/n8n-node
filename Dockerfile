FROM n8nio/n8n:latest

USER root
WORKDIR /data

# Copy package files first for better Docker layer caching
COPY package*.json /data/custom-nodes/n8n-nodes-mycustom/
COPY tsconfig.json gulpfile.js /data/custom-nodes/n8n-nodes-mycustom/

# Install all dependencies (including devDependencies for build)
RUN cd /data/custom-nodes/n8n-nodes-mycustom \
    && npm install --include=dev --unsafe-perm

# Copy source code
COPY . /data/custom-nodes/n8n-nodes-mycustom

# Build the project
RUN cd /data/custom-nodes/n8n-nodes-mycustom \
    && npm run build \
    && npm prune --omit=dev

# Switch back to node user
USER node

# Tell n8n where custom nodes are
ENV N8N_CUSTOM_EXTENSIONS=/data/custom-nodes
