FROM python:3.13-slim
WORKDIR /app
COPY server.py maintenance.py ./
COPY public ./public
RUN mkdir -p /data && chown 65532:65532 /data
USER 65532:65532
ENV CHALKLINE_CONTAINER=1 HOST=0.0.0.0 PORT=8765 DATA_DIR=/data PYTHONDONTWRITEBYTECODE=1
EXPOSE 8765
CMD ["python","server.py"]

