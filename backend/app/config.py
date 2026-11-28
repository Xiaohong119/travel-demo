from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# app/config.py -> parents[2] = tuban-demo 根目录
_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            str(_ROOT / "backend" / ".env"),
            str(_ROOT / ".env"),
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "途伴Demo"

    # LLM（OpenAI兼容协议）
    llm_api_key: str = ""
    llm_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    llm_model: str = "qwen-turbo"
    llm_vision_model: str = "qwen-vl-plus"
    llm_temperature: float = 0.3

    # 高德Web端JS Key
    amap_key: str = ""
    # 高德Web服务Key（REST取POI图片/详情用；与JS Key不通用，控制台可免费创建）
    amap_web_key: str = ""

    # 数据库
    db_url: str = f"sqlite:///{(_ROOT / 'data' / 'tuban.db').as_posix()}"


settings = Settings()
