from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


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
