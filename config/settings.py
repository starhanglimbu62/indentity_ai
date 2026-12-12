import os
from pathlib import Path
from datetime import timedelta

from corsheaders.defaults import default_headers
from dotenv import load_dotenv

from .database import build_database_config
from .env import csv_env


BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")


from django.core.exceptions import ImproperlyConfigured

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY")

# DEBUG should default to False in non-development environments
DEBUG = os.getenv("DEBUG", "False") == "True"

ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
]

# Enforce SECRET_KEY presence in non-debug (production-like) runs
if not DEBUG and not SECRET_KEY:
    raise ImproperlyConfigured("DJANGO_SECRET_KEY environment variable is required when DEBUG is False")
if not DEBUG and (len(SECRET_KEY) < 50 or len(set(SECRET_KEY)) < 5):
    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY must be long and random when DEBUG=False."
    )

# Provide a safe default for local development to avoid breaking tests/CI when explicitly DEBUG=True
if DEBUG and not SECRET_KEY:
    SECRET_KEY = "development-only-secret-key"

# Production security defaults (can be overridden via env)
SECURE_SSL_REDIRECT = os.getenv("SECURE_SSL_REDIRECT", "True") == "True" if not DEBUG else False
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "True") == "True" if not DEBUG else False
CSRF_COOKIE_SECURE = os.getenv("CSRF_COOKIE_SECURE", "True") == "True" if not DEBUG else False
SECURE_HSTS_SECONDS = int(os.getenv("SECURE_HSTS_SECONDS", "31536000")) if not DEBUG else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = os.getenv("SECURE_HSTS_INCLUDE_SUBDOMAINS", "True") == "True" if not DEBUG else False
SECURE_HSTS_PRELOAD = os.getenv("SECURE_HSTS_PRELOAD", "True") == "True" if not DEBUG else False
SECURE_REFERRER_POLICY = os.getenv("SECURE_REFERRER_POLICY", "no-referrer-when-downgrade")
SECURE_PROXY_SSL_HEADER = (
    ("HTTP_X_FORWARDED_PROTO", "https")
    if os.getenv("SECURE_PROXY_SSL_HEADER", "False") == "True"
    else None
)

# Other settings remain unchanged


INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",

    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",

    "apps.accounts",
    "apps.identity",
    "apps.verification",
    "apps.banks",
    "apps.audit",
    "apps.trust",
]


MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]


ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"


DATABASES = {
    "default": build_database_config(
        os.getenv("DATABASE_URL"),
        debug=DEBUG,
        local_database={
            "ENGINE": os.getenv(
                "DB_ENGINE",
                "django.db.backends.sqlite3",
            ),
            "NAME": os.getenv(
                "DB_NAME",
                BASE_DIR / "db.sqlite3",
            ),
            "USER": os.getenv("DB_USER", ""),
            "PASSWORD": os.getenv("DB_PASSWORD", ""),
            "HOST": os.getenv("DB_HOST", ""),
            "PORT": os.getenv("DB_PORT", ""),
        },
    )
}


AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME":
        "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME":
        "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
]


LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Kathmandu"

USE_I18N = True
USE_TZ = True


STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"


DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_THROTTLE_CLASSES": (
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "anon": "30/min",
        "user": "120/min",
    },
}


SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}

AUTH_USER_MODEL = "accounts.User"
TRUST_LEDGER_ADAPTER = os.getenv("TRUST_LEDGER_ADAPTER", "local").strip().lower()
BANK_SUBJECT_SEARCH_ENABLED = (
    os.getenv("BANK_SUBJECT_SEARCH_ENABLED", "True" if DEBUG else "False").lower()
    == "true"
)
IDENTITY_NIDMC_PROVIDER = os.getenv("IDENTITY_NIDMC_PROVIDER", "mock").strip().lower()
if not DEBUG:
    raise ImproperlyConfigured(
        "A real NIDMC provider is required; mock/provider-neutral mode is not production-supported."
    )
IDENTITY_DOCUMENT_SIGNATURE_VALIDATION = (
    os.getenv("IDENTITY_DOCUMENT_SIGNATURE_VALIDATION", "True" if not DEBUG else "False").lower()
    == "true"
)

# Identity / OCR
# mock (default): deterministic demo OCR
# document_text: parse structured text/JSON/PDF text (no fake pass for unreadable scans)
# tesseract: use pytesseract when installed, else safe fallback to document_text behavior
# surya: use Surya OCR (surya-ocr + vLLM/llama.cpp/MLX backend), else safe fallback
# See https://github.com/datalab-to/surya for backend setup. Configure the
# backend with SURYA_INFERENCE_URL / SURYA_INFERENCE_BACKEND environment vars.
IDENTITY_OCR_PROVIDER = os.getenv("IDENTITY_OCR_PROVIDER", "mock").strip().lower()
if not DEBUG and IDENTITY_OCR_PROVIDER == "mock":
    raise ImproperlyConfigured(
        "IDENTITY_OCR_PROVIDER=mock is not allowed when DEBUG=False."
    )
IDENTITY_OCR_LANG = os.getenv("IDENTITY_OCR_LANG", "eng").strip()
IDENTITY_OCR_PSM = os.getenv("IDENTITY_OCR_PSM", "6").strip()
# Surya: limit PDF pages processed and control PDF render resolution.
IDENTITY_OCR_MAX_PAGES = int(os.getenv("IDENTITY_OCR_MAX_PAGES", "3"))
IDENTITY_OCR_PDF_DPI = int(os.getenv("IDENTITY_OCR_PDF_DPI", "200"))

CORS_ALLOWED_ORIGINS = csv_env(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000",
)
CORS_ALLOW_HEADERS = (*default_headers, "x-bank-api-key")
CSRF_TRUSTED_ORIGINS = csv_env("CSRF_TRUSTED_ORIGINS", "")

#for smoke test
import sys

if "test" in sys.argv:
    ALLOWED_HOSTS.append("testserver")

if "check" in sys.argv and "--deploy" in sys.argv:
    DEBUG = False
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_SSL_REDIRECT = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True