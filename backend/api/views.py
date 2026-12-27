from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.response import Response
from langchain_core.prompts import PromptTemplate
import PyPDF2
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework import status, viewsets
from .models import Conversation, Message, UploadedPDF
from django.contrib.auth.models import User
from .serializer import (
    ConversationCreateSerializer,
    ConversationDetailSerializer,
    ConversationListSerializer,
    MessageSerializer,
    UserSerializer,
    UploadListSerializer,
)
import os
from groq import Groq
from dotenv import load_dotenv



load_dotenv()
client = Groq(
    api_key=os.getenv("GROQ_API_KEY")
)
def pdf_to_text(pdf_file):
    reader = PyPDF2.PdfReader(pdf_file)
    pages = [page.extract_text() or '' for page in reader.pages]
    return '\n'.join(pages)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def conversations(request):
    if request.method == 'GET':
        user_conversations = Conversation.objects.filter(user=request.user).order_by(
            '-updated_at', '-id'
        )
        return Response(ConversationListSerializer(user_conversations, many=True).data)

    serializer = ConversationCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    conversation = serializer.save(user=request.user)
    return Response(
        ConversationListSerializer(conversation).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(['GET', 'DELETE'])
@permission_classes([IsAuthenticated])
def conversation_detail(request, conversation_id):
    conversation = get_object_or_404(
        Conversation.objects.prefetch_related('messages'),
        id=conversation_id,
        user=request.user,
    )

    if request.method == 'DELETE':
        conversation.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    return Response(ConversationDetailSerializer(conversation).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def conversation_uploadpdf(request, conversation_id):
    conversation = get_object_or_404(
        Conversation,
        id=conversation_id,
        user=request.user,
    )
    uploaded_file = request.FILES.get('file')
    prompt = request.data.get('prompt', '').strip()

    if not uploaded_file:
        return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)
    if not prompt:
        return Response({'error': 'No prompt provided'}, status=status.HTTP_400_BAD_REQUEST)

    text = pdf_to_text(uploaded_file)
    prompt_template = PromptTemplate(
        input_variables=['pdf_text', 'prompt'],
        template='{pdf_text}\n\n{prompt}',
    )
    chat_completion = client.chat.completions.create(
        messages=[
            {
                'role': 'user',
                'content': prompt_template.format(pdf_text=text, prompt=prompt),
            }
        ],
        model='openai/gpt-oss-120b',
    )
    assistant_reply = chat_completion.choices[0].message.content
    if not assistant_reply:
        return Response(
            {'error': 'The assistant returned an empty response.'},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    uploaded_file.seek(0)
    with transaction.atomic():
        UploadedPDF.objects.create(
            name=uploaded_file.name,
            user=request.user,
            conversation=conversation,
            file=uploaded_file,
        )
        user_message = Message.objects.create(
            conversation=conversation,
            role=Message.USER,
            content=prompt,
        )
        assistant_message = Message.objects.create(
            conversation=conversation,
            role=Message.ASSISTANT,
            content=assistant_reply,
        )
        if conversation.title == 'New Conversation':
            conversation.title = prompt[:255]
        conversation.save(update_fields=['title', 'updated_at'])

    return Response({
        'response': assistant_reply,
        'messages': MessageSerializer([user_message, assistant_message], many=True).data,
        'conversation': ConversationListSerializer(conversation).data,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def uploadpdfList(request):
    if request.method != 'GET':
        return Response({'error': 'Method not allowed'}, status=405)
    
    pdf_info = UploadedPDF.objects.filter(user=request.user)
    new_data = UploadListSerializer(pdf_info, many=True)
    return Response(new_data.data)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_uploaded_pdf(request, pdf_id):
    try:
        pdf = UploadedPDF.objects.get(id=pdf_id, user=request.user)
    except UploadedPDF.DoesNotExist:
        return Response({'error': 'PDF not found'}, status=404)

    if pdf.file:
        pdf.file.delete(save=False)
    pdf.delete()
    return Response(status=204)
        

class UserViewset(viewsets.ModelViewSet):
    queryset = User.objects.order_by('pk')
    serializer_class = UserSerializer
    permission_classes = [IsAdminUser]

    def get_permissions(self):
        if self.action == 'create':
            return [AllowAny()]
        return super().get_permissions()