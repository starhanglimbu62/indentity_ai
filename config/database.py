import dj_database_url
from django.core.exceptions import ImproperlyConfigured


POSTGRESQL_ENGINE = "django.db.backends.postgresql"


def build_database_config(
    database_url: str | None,
    *,
    debug: bool,
    local_database: dict[str, object],
) -> dict[str, object]:
    if database_url and database_url.strip():
        config = dj_database_url.parse(
            database_url.strip(),
            conn_max_age=60,
            conn_health_checks=True,
        )
        if not debug and config["ENGINE"] != POSTGRESQL_ENGINE:
            raise ImproperlyConfigured(
                "DATABASE_URL must use PostgreSQL when DEBUG is False."
            )
        return config

    if not debug:
        raise ImproperlyConfigured(
            "DATABASE_URL is required when DEBUG is False."
        )

    return local_database
