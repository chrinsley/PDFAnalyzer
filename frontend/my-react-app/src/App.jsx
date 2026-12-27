import { useContext, useEffect, useRef, useState } from 'react'
import './App.css'
import { instance } from '../api/api'
import { AuthContext } from '../context/AuthContext'
import DeleteButton from '../Component/DeleteButton'

const initialMessages = [{ role: 'assistant', content: 'Upload a PDF and start a conversation.' }]

const getChatStorageKey = (token) => {
  if (!token) {
    return null
  }

  try {
    const encodedPayload = token.split('.')[1]
    if (!encodedPayload) {
      return null
    }

    const base64Payload = encodedPayload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(encodedPayload.length + ((4 - (encodedPayload.length % 4)) % 4), '=')
    const userId = JSON.parse(window.atob(base64Payload)).user_id

    return userId == null ? null : `pdf-chat-messages-${userId}`
  } catch (tokenError) {
    console.error('Could not identify the account for chat history:', tokenError)
    return null
  }
}

const loadChatMessages = (storageKey) => {
  if (typeof window === 'undefined' || !storageKey) {
    return initialMessages
  }

  try {
    const savedMessages = localStorage.getItem(storageKey)
    if (savedMessages) {
      const parsedMessages = JSON.parse(savedMessages)
      if (Array.isArray(parsedMessages) && parsedMessages.length > 0) {
        return parsedMessages
      }
    }
  } catch (storageError) {
    console.error('Failed to load saved chat history:', storageError)
  }

  return initialMessages
}

function App() {
  const { logout, token } = useContext(AuthContext)
  const chatStorageKey = getChatStorageKey(token)
  const [file, setFile] = useState(null)
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState(() => loadChatMessages(chatStorageKey))
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [name, setName] = useState([])
  const messagesEndRef = useRef(null)
  
  // const useSimplerTimer = () => {
  //   const [time, setTime] = useState({
  //     timeValue: 0,
  //     prevTime: Date.now()
  //   });

  //   useEffect(() => {
  //     const interval = setInterval(() => {
  //       const now = Date.now();

  //       setTime(prev => ({
  //         timeValue: prev.timeValue + (now - prev.prevTime),
  //         prevTime: now
  //       }));
  //     }, 1000);

  //     return () => clearInterval(interval);
  //   }, []);

  //  return Math.round(time.timeValue / 1000);
  // };

  // const elapsedTime = useSimplerTimer(loading);
 
 

  const handleFileChange = (event) => {
    setFile(event.target.files?.[0] ?? null)
    setError(null)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError(null)

    if (!file) {
      setError('Please choose a PDF file before submitting.')
      return
    }

    const trimmedPrompt = prompt.trim()

    // if (!trimmedPrompt) {
    //   setError('Please enter a prompt to process the PDF.')
    //   return
    // }

    setMessages((prev) => [...prev, { role: 'user', content: trimmedPrompt }])

    const formData = new FormData()
    formData.append('name', file.name)
    formData.append('file', file)
    formData.append('prompt', trimmedPrompt)

    setLoading(true)
    setPrompt('')
    

    try {
      const res = await instance.post('api/uploadpdf/', formData)

      if (res.status !== 200) {
        throw new Error('Upload failed')
      }

      
      const assistantReply = res.data.response || 'No response returned from the server.'
      setMessages((prev) => [...prev, { role: 'assistant', content: assistantReply }])
    } catch (uploadError) {
      setError(uploadError.message)
      setMessages((prev) => [...prev, { role: 'assistant', content: 'Sorry, I could not generate a response.' }])
    } finally {
      setLoading(false)
    }
  }

   const fetchUploadList = async () => {
    try {
      const response = await instance.get("api/uploadpdfList/");
      if (!Array.isArray(response.data)) {
        throw new Error('The upload list response is not a list.')
      }

      setName(response.data)
      if (response.data.some((pdf) => pdf.id == null)) {
        setError('The server did not return IDs for uploaded PDFs. Restart the backend and reload this page.')
      }
    } catch (error) {
      console.error(error);
      setError('Could not load uploaded PDFs.')
    }
  };
  useEffect(() => {
    fetchUploadList()
  }, [])

  const handleDeletePdf = async (pdf) => {
    if (pdf.id == null) {
      setError('This PDF has no record ID. Restart the backend and reload the page before deleting it.')
      return
    }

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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    if (!chatStorageKey) {
      return
    }

    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(messages))
      
    } catch (storageError) {
      console.error('Failed to save chat history:', storageError)
    }
  }, [chatStorageKey, messages])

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
          <div className="sidebar-card compact">
            <p className="sidebar-label">Last Pdf Upload</p>
            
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
