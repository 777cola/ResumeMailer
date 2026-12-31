FROM python:3.11-slim

WORKDIR /app

# 创建非 root 运行用户
RUN useradd --create-home --shell /bin/sh appuser

# 安装依赖
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 复制项目文件
COPY . .

# 数据目录仅归运行用户读写（存放邮箱授权码、API Key、附件和投递日志）
RUN mkdir -p /data && chown -R appuser:appuser /data /app && chmod 700 /data

USER appuser

VOLUME /data

ENV HOST=0.0.0.0
ENV PORT=8765
ENV RESUMEMAILER_DATA=/data

EXPOSE 8765

CMD ["python", "main.py"]
