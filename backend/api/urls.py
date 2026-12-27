from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from .views import (
    UserViewset,
    conversation_detail,
    conversation_uploadpdf,
    conversations,
    uploadpdfList,
    delete_uploaded_pdf,
)

router = DefaultRouter()
router.register(r'users', UserViewset,  basename='users')

urlpatterns = [
    path("token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("conversations/", conversations, name="conversations"),
    path("conversations/<int:conversation_id>/", conversation_detail, name="conversation_detail"),
    path(
        "conversations/<int:conversation_id>/uploadpdf/",
        conversation_uploadpdf,
        name="conversation_uploadpdf",
    ),
    path("uploadpdfList/", uploadpdfList, name="uploadpdfList"),
    path("uploadpdf/<int:pdf_id>/", delete_uploaded_pdf, name="delete_uploaded_pdf"),
]

urlpatterns += router.urls