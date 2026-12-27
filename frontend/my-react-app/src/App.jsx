import { useContext, useEffect, useRef, useState } from 'react'
import './App.css'
import { instance } from '../api/api'
import { AuthContext } from '../context/AuthContext'
import DeleteButton from '../Component/DeleteButton'

const initialMessage = {
  role: 'assistant',
  content: 'Upload a PDF and start a conversation.',
}

function App() {
  const [file, setFile] = useState(null)
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState([initialMessage])
  const [conversationId, setConversationId] = useState(null)
  const [conversations, setConversations] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const { logout } = useContext(AuthContext)
  const [name, setName] = useState([])
  const messagesEndRef = useRef(null)

  const handleFileChange = (event) => {
    setFile(event.target.files?.[0] ?? null)
    setError(null)
  }

  const fetchUploadList = async () => {
    try {
      const response = await instance.get('api/uploadpdfList/')
      if (!Array.isArray(response.data)) {
        throw new Error('The upload list response is not a list.')
      }

      setName(response.data)
    } catch (error) {
      console.error('Could not load uploaded PDFs:', error)
      setError('Could not load uploaded PDFs.')
    }
  }

  const loadConversation = async (id) => {
    try {
      const response = await instance.get(`api/conversations/${id}/`)
      setConversationId(response.data.id)
      setMessages(response.data.messages.length ? response.data.messages : [initialMessage])
      setError(null)
    } catch (loadError) {
      console.error('Could not load conversation:', loadError)
      setError('Could not load this conversation.')
    }
  }

  const fetchConversations = async () => {
    try {
      const response = await instance.get('api/conversations/')
      if (!Array.isArray(response.data)) {
        throw new Error('The conversation list response is not a list.')
      }

      setConversations(response.data)
      if (response.data.length > 0) {
        await loadConversation(response.data[0].id)
      } else {
        setConversationId(null)
        setMessages([initialMessage])
      }
    } catch (loadError) {
      console.error('Could not load conversations:', loadError)
      setError('Could not load your conversations.')
    }
  }

  const createConversation = async (title = 'New Conversation') => {
    try {
      const response = await instance.post('api/conversations/', { title })
      setConversations((current) => [response.data, ...current])
      setConversationId(response.data.id)
      setMessages([initialMessage])
      setError(null)
      return response.data
    } catch (createError) {
      console.error('Could not create conversation:', createError)
      setError('Could not create a new conversation.')
      return null
    }
  }

  const handleDeleteConversation = async (conversation) => {
    if (!window.confirm(`Delete "${conversation.title}" and its messages?`)) {
      return
    }

    try {
      await instance.delete(`api/conversations/${conversation.id}/`)
      const remaining = conversations.filter((item) => item.id !== conversation.id)
      setConversations(remaining)

      if (conversationId === conversation.id) {
        if (remaining.length > 0) {
          await loadConversation(remaining[0].id)
        } else {
          setConversationId(null)
          setMessages([initialMessage])
        }
      }
      setError(null)
    } catch (deleteError) {
      console.error('Could not delete conversation:', deleteError)
      setError('Could not delete this conversation.')
    }
  }

  const handleDeletePdf = async (pdf) => {
    if (!window.confirm(`Delete "${pdf.name}"?`)) {
      return
    }

    setError(null)
    try {
      await instance.delete(`api/uploadpdf/${pdf.id}/`)
      setName((currentName) => currentName.filter((item) => item.id !== pdf.id))
    } catch (deleteError) {
      console.error(deleteError)
      setError('Could not delete the PDF. Please try again.')
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError(null)

    if (!file) {
      setError('Please choose a PDF file before submitting.')
      return
    }

    const trimmedPrompt = prompt.trim()
    if (!trimmedPrompt) {
      setError('Please enter a prompt to process the PDF.')
      return
    }

    setLoading(true)
    setPrompt('')

    try {
      let activeConversationId = conversationId
      if (!activeConversationId) {
        const newConversation = await createConversation(trimmedPrompt.slice(0, 255))
        if (!newConversation) {
          return
        }
        activeConversationId = newConversation.id
      }

      const formData = new FormData()
      formData.append('file', file)
      formData.append('prompt', trimmedPrompt)
      const response = await instance.post(
        `api/conversations/${activeConversationId}/uploadpdf/`,
        formData,
      )

      setMessages((current) => [...current, ...response.data.messages])
      setConversations((current) => [
        response.data.conversation,
        ...current.filter((item) => item.id !== activeConversationId),
      ])
      await fetchUploadList()
    } catch (uploadError) {
      console.error('Could not process PDF prompt:', uploadError)
      setError(uploadError.response?.data?.error || 'Could not process the PDF.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchConversations()
    fetchUploadList()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  return (
    <div className="page-shell">
      <div className="chat-app">
        <aside className="sidebar">
          <div className="brand">PDF Chat</div>
          <div className="sidebar-card">
            <p className="sidebar-label">Upload PDF</p>
            <label className="upload-pill" htmlFor="pdf-upload">
              {file ? file.name : 'Choose PDF'}
            </label>
            <input id="pdf-upload" type="file" accept="application/pdf" onChange={handleFileChange} />
          </div>
          <div className="sidebar-card conversation-card">
            <div className="conversation-list-heading">
              <p className="sidebar-label">Conversations</p>
              <button
                className="new-conversation-button"
                type="button"
                onClick={() => createConversation()}
                disabled={loading}
              >
                + New Chat
              </button>
            </div>
            {conversations.map((conversation) => (
              <div
                className={`conversation-item ${conversation.id === conversationId ? 'active' : ''}`}
                key={conversation.id}
              >
                <button
                  className="conversation-open-button"
                  type="button"
                  onClick={() => loadConversation(conversation.id)}
                  title={conversation.title}
                >
                  {conversation.title}
                </button>
                <DeleteButton
                  onDelete={() => handleDeleteConversation(conversation)}
                  label={`Delete conversation ${conversation.title}`}
                />
              </div>
            ))}
          </div>
          <div className="sidebar-card compact">
            <p className="sidebar-label">Uploaded PDFs</p>
            
            {name?.map((pdf, index) => (
              <div className="pdf-name" key={pdf.id ?? `${pdf.name}-${index}`} title={pdf.name}>
                <span className="pdf-name-text">{pdf.name}</span>
                <DeleteButton
                  onDelete={() => handleDeletePdf(pdf)}
                  label={`Delete ${pdf.name}`}
                  disabled={pdf.id == null}
                />
              </div>
            ))}
            
          </div>
        </aside>

        <main className="chat-panel">
          <div className="chat-header">
            <div className="chat-heading">
              <p className="eyebrow">AI Assistant</p>
              <h1>Ask anything about your document</h1>
            </div>
            <button className="logout-button" type="button" onClick={logout}>
              Logout
            </button>
          </div>

          <div className="messages">
            {messages.map((message, index) => (
              
              <div key={`${message.role}-${index}`} className={`message-row ${message.role}`}>
                 {/* {message.content ? <p>yes</p> : <p>No</p>} */}
                <div className={`avatar ${message.role === 'assistant' ? 'ai' : ''}`}>
                  {message.role === 'assistant' ? 'A' : 'U'}
                </div>
                <div className={`bubble ${message.role === 'assistant' ? 'assistant-bubble' : ''}`}>
                  {message.role === 'assistant' ? <pre>{message.content}</pre> : message.content}
                </div>
              </div>
            ))}

            {loading && (
              <div className="message-row assistant">
                <div className="avatar ai">A</div>
                <div className="bubble assistant-bubble typing-indicator" role="status" aria-label="Assistant is typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}

            {error && <p className="error-message">{error}</p>}
            <div ref={messagesEndRef} />
          </div>
          
          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              className="prompt-input"
              placeholder="Ask a question about the PDF..."
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={3}
            />
            
            <button className="submit-button" type="submit" disabled={loading}>
              {loading ? 'Thinking...' : 'Send'}
            </button>

          </form>
          
        </main>
      </div>
    </div>
  )
}

export default App
