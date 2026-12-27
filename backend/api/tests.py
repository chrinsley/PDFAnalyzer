from io import BytesIO
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from PyPDF2 import PdfWriter

from .models import Conversation, Message, UploadedPDF


class UserRegistrationTests(APITestCase):
    def test_registration_hashes_password_and_allows_login(self):
        registration_response = self.client.post(
            reverse('users-list'),
            {
                'username': 'new-user',
                'email': 'new-user@example.com',
                'password': 'a-strong-password',
            },
            format='json',
        )

        self.assertEqual(registration_response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn('password', registration_response.data)

        user = User.objects.get(username='new-user')
        self.assertTrue(user.check_password('a-strong-password'))

        token_response = self.client.post(
            reverse('token_obtain_pair'),
            {'username': 'new-user', 'password': 'a-strong-password'},
            format='json',
        )
        self.assertEqual(token_response.status_code, status.HTTP_200_OK)
        self.assertIn('access', token_response.data)

    def test_password_update_hashes_new_password(self):
        user = User.objects.create_user(
            username='existing-user',
            password='old-password',
            is_staff=True,
        )
        self.client.force_authenticate(user)

        response = self.client.patch(
            reverse('users-detail', args=[user.pk]),
            {'password': 'new-password'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        user.refresh_from_db()
        self.assertTrue(user.check_password('new-password'))

    def test_user_list_pagination_has_stable_order(self):
        admin = User.objects.create_user(
            username='admin',
            password='admin-password',
            is_staff=True,
        )
        User.objects.bulk_create(
            [User(username=f'user-{index:02d}') for index in range(12)]
        )
        self.client.force_authenticate(admin)

        response = self.client.get(reverse('users-list'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [user['username'] for user in response.data['results']],
            ['admin', *[f'user-{index:02d}' for index in range(9)]],
        )

    def test_user_list_is_not_public(self):
        response = self.client.get(reverse('users-list'))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ConversationAPITests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='alice', password='password')
        self.other_user = User.objects.create_user(username='bob', password='password')
        self.conversation = Conversation.objects.create(user=self.user, title='Alice chat')
        self.other_conversation = Conversation.objects.create(
            user=self.other_user,
            title='Bob chat',
        )
        self.client.force_authenticate(self.user)
        self.media_directory = TemporaryDirectory()
        self.addCleanup(self.media_directory.cleanup)
        self.media_settings = override_settings(MEDIA_ROOT=self.media_directory.name)
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)

    def test_conversation_endpoints_are_scoped_to_authenticated_user(self):
        response = self.client.get(reverse('conversations'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item['id'] for item in response.data],
            [self.conversation.id],
        )
        self.assertEqual(
            self.client.get(
                reverse('conversation_detail', args=[self.other_conversation.id])
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(
                reverse('conversation_detail', args=[self.other_conversation.id])
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_upload_saves_pdf_and_both_messages_to_owned_conversation(self):
        pdf_buffer = BytesIO()
        pdf_writer = PdfWriter()
        pdf_writer.add_blank_page(width=72, height=72)
        pdf_writer.write(pdf_buffer)
        uploaded_pdf = SimpleUploadedFile(
            'sample.pdf',
            pdf_buffer.getvalue(),
            content_type='application/pdf',
        )
        completion = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content='Answer from AI'))]
        )

        with patch(
            'api.views.client.chat.completions.create',
            return_value=completion,
        ) as create_completion:
            response = self.client.post(
                reverse('conversation_uploadpdf', args=[self.conversation.id]),
                {'file': uploaded_pdf, 'prompt': 'Summarize this document'},
                format='multipart',
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [message['role'] for message in response.data['messages']],
            [Message.USER, Message.ASSISTANT],
        )
        self.assertEqual(
            [message['content'] for message in response.data['messages']],
            ['Summarize this document', 'Answer from AI'],
        )
        self.assertEqual(
            Message.objects.filter(conversation=self.conversation).count(),
            2,
        )
        saved_pdf = UploadedPDF.objects.get(conversation=self.conversation)
        self.assertEqual(saved_pdf.user, self.user)
        self.assertEqual(self.conversation.messages.first().content, 'Summarize this document')
        create_completion.assert_called_once()

    def test_user_cannot_upload_into_another_users_conversation(self):
        response = self.client.post(
            reverse('conversation_uploadpdf', args=[self.other_conversation.id]),
            {'prompt': 'This should not be accepted'},
            format='multipart',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
