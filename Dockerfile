FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
ENV PIP_BREAK_SYSTEM_PACKAGES=1
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=10000

# Node 22 provides the app runtime; Python + ffmpeg support the local Vosk
# speech fallback used by phones. The Vosk model itself is downloaded during
# the build so the repository does not need to carry 66 MB of binary data.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    ffmpeg \
    libatomic1 \
    libgomp1 \
    python3 \
    python3-pip \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . .

# Installs vosk into the system Python and downloads the small Chinese model.
RUN bash scripts/setup-voice.sh \
  && rm -f models/vosk-small-cn.zip

EXPOSE 10000

CMD ["node", "server.js"]
