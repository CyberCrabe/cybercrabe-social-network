// Configuration de l'application
const config = {
    user: {
        id: generateUserId(),
        name: prompt("Entrez votre nom:", "Utilisateur" + Math.floor(Math.random() * 1000)),
        avatar: generateAvatar()
    },
    signalingServer: 'wss://cybercrabe-signaling.herokuapp.com' // À remplacer par votre serveur
};

// État de l'application
const state = {
    users: [],
    connections: {},
    messages: JSON.parse(localStorage.getItem('messages')) || [],
    posts: JSON.parse(localStorage.getItem('posts')) || [],
    currentChatUser: null,
    rtcConfig: {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:stun3.l.google.com:19302' },
            { urls: 'stun:stun4.l.google.com:19302' }
        ]
    }
};

// Générer un ID utilisateur unique
function generateUserId() {
    return 'user-' + Math.random().toString(36).substr(2, 9);
}

// Générer un avatar basé sur le nom
function generateAvatar() {
    return config.user.name.substr(0, 2).toUpperCase();
}

// Initialisation de l'application
function init() {
    setupUI();
    setupWebRTC();
    setupEventListeners();
    loadInitialData();
}

// Configuration de l'interface utilisateur
function setupUI() {
    document.getElementById('userAvatar').textContent = config.user.avatar;
    document.getElementById('userName').textContent = config.user.name;
    document.getElementById('userStatus').textContent = 'En ligne';
}

// Configuration des événements
function setupEventListeners() {
    // Événements pour le chat
    document.getElementById('messageInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMessage();
    });

    // Événements pour les vues
    window.showView = showView;
    window.sendMessage = sendMessage;
}

// Chargement des données initiales
function loadInitialData() {
    // Ajouter une publication initiale si aucune n'existe
    if (state.posts.length === 0) {
        state.posts.push({
            id: 'post-' + Date.now(),
            author: config.user,
            content: 'Bienvenue sur CSM - Cybercrabe Social Media !',
            timestamp: new Date().toISOString(),
            likes: 0,
            comments: 0
        });
        localStorage.setItem('posts', JSON.stringify(state.posts));
    }

    renderPosts();
    renderOnlineUsers();
}

// Configuration WebRTC
function setupWebRTC() {
    // Créer une nouvelle connexion WebSocket au serveur de signalisation
    const signalingSocket = new WebSocket(config.signalingServer);

    signalingSocket.onopen = () => {
        console.log('Connecté au serveur de signalisation');
        // Envoyer notre information utilisateur
        signalingSocket.send(JSON.stringify({
            type: 'register',
            user: config.user
        }));
    };

    signalingSocket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleSignal(data);
    };

    signalingSocket.onerror = (error) => {
        console.error('Erreur WebSocket:', error);
        alert('Erreur de connexion au serveur de signalisation. Certaines fonctionnalités peuvent ne pas fonctionner.');
    };

    // Stocker la connexion pour une utilisation ultérieure
    state.signalingSocket = signalingSocket;
}

// Gestion des signaux
function handleSignal(data) {
    switch (data.type) {
        case 'userJoined':
            addUserToNetwork(data.user);
            break;

        case 'userLeft':
            removeUserFromNetwork(data.userId);
            break;

        case 'offer':
            handleOffer(data.offer, data.senderId);
            break;

        case 'answer':
            handleAnswer(data.answer, data.senderId);
            break;

        case 'iceCandidate':
            handleICECandidate(data.candidate, data.senderId);
            break;

        case 'message':
            handleMessage(data.message, data.senderId);
            break;

        case 'post':
            handlePost(data.post);
            break;
    }
}

// Ajouter un utilisateur au réseau
function addUserToNetwork(user) {
    if (!state.users.some(u => u.id === user.id)) {
        state.users.push(user);
        renderOnlineUsers();

        // Créer une nouvelle connexion WebRTC avec cet utilisateur
        createPeerConnection(user.id);
    }
}

// Supprimer un utilisateur du réseau
function removeUserFromNetwork(userId) {
    state.users = state.users.filter(u => u.id !== userId);

    // Fermer la connexion WebRTC si elle existe
    if (state.connections[userId]) {
        state.connections[userId].close();
        delete state.connections[userId];
    }

    renderOnlineUsers();
}

// Créer une nouvelle connexion WebRTC
function createPeerConnection(remoteUserId) {
    const peerConnection = new RTCPeerConnection(state.rtcConfig);

    // Configuration des gestionnaires d'événements
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            state.signalingSocket.send(JSON.stringify({
                type: 'iceCandidate',
                candidate: event.candidate,
                receiverId: remoteUserId,
                senderId: config.user.id
            }));
        }
    };

    // Créer un canal de données
    const dataChannel = peerConnection.createDataChannel('chat');
    setupDataChannel(dataChannel, remoteUserId);

    peerConnection.ondatachannel = (event) => {
        setupDataChannel(event.channel, remoteUserId);
    };

    // Stocker la connexion
    state.connections[remoteUserId] = peerConnection;
}

// Configurer un canal de données
function setupDataChannel(channel, remoteUserId) {
    channel.onopen = () => {
        console.log('Canal de données ouvert avec', remoteUserId);
    };

    channel.onmessage = (event) => {
        const message = JSON.parse(event.data);
        handleDataChannelMessage(message, remoteUserId);
    };

    channel.onclose = () => {
        console.log('Canal de données fermé avec', remoteUserId);
    };
}

// Gérer un message du canal de données
function handleDataChannelMessage(message, senderId) {
    switch (message.type) {
        case 'message':
            handleMessage(message, senderId);
            break;

        case 'post':
            handlePost(message.post);
            break;
    }
}

// Gérer une offre WebRTC
async function handleOffer(offer, senderId) {
    const peerConnection = new RTCPeerConnection(state.rtcConfig);

    // Configuration des gestionnaires d'événements
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            state.signalingSocket.send(JSON.stringify({
                type: 'iceCandidate',
                candidate: event.candidate,
                receiverId: senderId,
                senderId: config.user.id
            }));
        }
    };

    // Créer un canal de données
    peerConnection.ondatachannel = (event) => {
        setupDataChannel(event.channel, senderId);
    };

    // Stocker la connexion
    state.connections[senderId] = peerConnection;

    try {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);

        state.signalingSocket.send(JSON.stringify({
            type: 'answer',
            answer: answer,
            receiverId: senderId,
            senderId: config.user.id
        }));
    } catch (error) {
        console.error('Erreur lors de la gestion de l\'offre:', error);
    }
}

// Gérer une réponse WebRTC
async function handleAnswer(answer, senderId) {
    if (state.connections[senderId]) {
        try {
            await state.connections[senderId].setRemoteDescription(new RTCSessionDescription(answer));
        } catch (error) {
            console.error('Erreur lors de la gestion de la réponse:', error);
        }
    }
}

// Gérer un candidat ICE
function handleICECandidate(candidate, senderId) {
    if (state.connections[senderId]) {
        state.connections[senderId].addIceCandidate(new RTCIceCandidate(candidate))
            .catch(error => console.error('Erreur lors de l\'ajout du candidat ICE:', error));
    }
}

// Gérer un message reçu
function handleMessage(message, senderId) {
    message.senderId = senderId;
    message.timestamp = message.timestamp || new Date().toISOString();
    state.messages.push(message);
    localStorage.setItem('messages', JSON.stringify(state.messages));

    if (state.currentChatUser === senderId) {
        displayMessage(message);
    } else {
        showNotification(`${getUserName(senderId)}: ${message.content}`);
    }
}

// Gérer une publication reçue
function handlePost(post) {
    post.timestamp = post.timestamp || new Date().toISOString();
    state.posts.unshift(post);
    localStorage.setItem('posts', JSON.stringify(state.posts));
    renderPosts();
}

// Afficher un message dans le chat
function displayMessage(message) {
    const chatMessages = document.getElementById('chatMessages');
    if (!chatMessages) return;

    const messageElement = document.createElement('div');
    messageElement.className = `message ${message.senderId === config.user.id ? 'sent' : 'received'}`;

    const senderName = message.senderId === config.user.id
        ? 'Vous'
        : getUserName(message.senderId);

    messageElement.innerHTML = `
        <div class="message-sender">${senderName}</div>
        <div class="message-content">${message.content}</div>
        <div class="message-time">${new Date(message.timestamp).toLocaleTimeString()}</div>
    `;

    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Afficher une notification
function showNotification(message) {
    // Utilisation de l'API Notification si disponible
    if (Notification.permission === 'granted') {
        new Notification('CSM - Nouveau message', {
            body: message,
            icon: 'https://via.placeholder.com/48'
        });
    } else {
        alert(message);
    }
}

// Obtenir le nom d'un utilisateur à partir de son ID
function getUserName(userId) {
    const user = state.users.find(u => u.id === userId);
    return user ? user.name : `Utilisateur ${userId.substr(0, 8)}`;
}

// Afficher les publications
function renderPosts() {
    const postsContainer = document.getElementById('postsContainer');
    if (!postsContainer) return;

    postsContainer.innerHTML = '';

    state.posts.forEach(post => {
        const postElement = document.createElement('div');
        postElement.className = 'post mb-4';
        postElement.innerHTML = `
            <div class="post-header">
                <div class="post-avatar">${post.author.avatar}</div>
                <div>
                    <div class="post-author">${post.author.name}</div>
                    <div class="post-time text-muted">${timeAgo(post.timestamp)}</div>
                </div>
            </div>
            <div class="post-content mb-3">${post.content}</div>
            <div class="d-flex gap-2">
                <button class="post-action" onclick="likePost('${post.id}')">
                    <i class="fas fa-thumbs-up"></i> ${post.likes}
                </button>
                <button class="post-action" onclick="showComments('${post.id}')">
                    <i class="fas fa-comment"></i> ${post.comments}
                </button>
            </div>
        `;
        postsContainer.appendChild(postElement);
    });
}

// Afficher les utilisateurs en ligne
function renderOnlineUsers() {
    const onlineUsers = document.getElementById('onlineUsers');
    if (!onlineUsers) return;

    onlineUsers.innerHTML = '';

    state.users.forEach(user => {
        if (user.id !== config.user.id) {
            const userElement = document.createElement('div');
            userElement.className = 'list-group-item list-group-item-action d-flex align-items-center';
            userElement.innerHTML = `
                <div class="avatar bg-primary text-white rounded-circle d-inline-flex align-items-center justify-content-center me-3" style="width: 40px; height: 40px;">
                    ${user.avatar}
                </div>
                <div class="flex-grow-1">
                    <div class="fw-bold">${user.name}</div>
                </div>
                <button class="btn btn-sm btn-outline-primary" onclick="startChat('${user.id}')">
                    Message
                </button>
            `;
            onlineUsers.appendChild(userElement);
        }
    });
}

// Afficher une vue spécifique
function showView(view) {
    const contentContainer = document.getElementById('contentContainer');
    if (!contentContainer) return;

    switch (view) {
        case 'feed':
            contentContainer.innerHTML = `
                <div class="card mb-4">
                    <div class="card-body">
                        <div class="d-flex mb-3">
                            <div class="avatar bg-primary text-white rounded-circle d-inline-flex align-items-center justify-content-center me-3" style="width: 50px; height: 50px;">
                                ${config.user.avatar}
                            </div>
                            <input type="text" class="form-control" placeholder="Quoi de neuf ?" id="postContent">
                        </div>
                        <button class="btn btn-primary" onclick="createPost()">Publier</button>
                    </div>
                </div>
                <div id="postsContainer"></div>
            `;
            renderPosts();
            break;

        case 'network':
            contentContainer.innerHTML = `
                <div class="card">
                    <div class="card-header">
                        <h5 class="mb-0">Réseau</h5>
                    </div>
                    <div class="card-body">
                        <div class="input-group mb-3">
                            <input type="text" class="form-control" placeholder="Rechercher des utilisateurs..." id="searchInput">
                        </div>
                        <div id="onlineUsers" class="list-group"></div>
                    </div>
                </div>
            `;
            renderOnlineUsers();
            break;

        case 'messages':
            contentContainer.innerHTML = `
                <div class="card">
                    <div class="card-header">
                        <h5 class="mb-0">Messages</h5>
                    </div>
                    <div class="card-body">
                        <div class="list-group" id="conversationsList">
                            <!-- Liste des conversations -->
                        </div>
                    </div>
                </div>
            `;
            renderConversations();
            break;
    }

    setupEventListeners();
}

// Créer une nouvelle publication
function createPost() {
    const postContent = document.getElementById('postContent');
    if (!postContent) return;

    const content = postContent.value.trim();
    if (!content) return;

    const newPost = {
        id: 'post-' + Date.now(),
        author: config.user,
        content: content,
        timestamp: new Date().toISOString(),
        likes: 0,
        comments: 0
    };

    state.posts.unshift(newPost);
    localStorage.setItem('posts', JSON.stringify(state.posts));
    renderPosts();
    postContent.value = '';

    // Envoyer la publication à tous les utilisateurs connectés
    broadcastMessage({
        type: 'post',
        post: newPost
    });
}

// Envoyer un message à tous les utilisateurs connectés
function broadcastMessage(message) {
    // Envoyer via WebRTC à tous les utilisateurs connectés
    Object.keys(state.connections).forEach(userId => {
        if (state.connections[userId].dataChannel) {
            state.connections[userId].dataChannel.send(JSON.stringify(message));
        }
    });

    // Envoyer aussi via le serveur de signalisation pour les utilisateurs qui ne sont pas encore connectés
    if (state.signalingSocket) {
        state.signalingSocket.send(JSON.stringify({
            type: 'broadcast',
            message: message,
            senderId: config.user.id
        }));
    }
}

// Démarrer un chat avec un utilisateur
function startChat(userId) {
    state.currentChatUser = userId;
    const user = state.users.find(u => u.id === userId);

    // Mettre à jour le titre du modal
    document.getElementById('chatModalTitle').textContent = `Chat avec ${user.name}`;

    // Afficher le modal
    const chatModal = new bootstrap.Modal(document.getElementById('chatModal'));
    chatModal.show();

    // Afficher les messages précédents avec cet utilisateur
    displayPreviousMessages(userId);
}

// Afficher les messages précédents avec un utilisateur
function displayPreviousMessages(userId) {
    const chatMessages = document.getElementById('chatMessages');
    if (!chatMessages) return;

    chatMessages.innerHTML = '';

    const messages = state.messages.filter(m =>
        (m.senderId === userId && m.receiverId === config.user.id) ||
        (m.senderId === config.user.id && m.receiverId === userId)
    );

    if (messages.length === 0) {
        chatMessages.innerHTML = '<div class="text-center text-muted py-3">Aucun message</div>';
        return;
    }

    messages.forEach(displayMessage);
}

// Envoyer un message
function sendMessage() {
    const messageInput = document.getElementById('messageInput');
    if (!messageInput || !state.currentChatUser) return;

    const content = messageInput.value.trim();
    if (!content) return;

    const message = {
        id: 'msg-' + Date.now(),
        senderId: config.user.id,
        receiverId: state.currentChatUser,
        content: content,
        timestamp: new Date().toISOString()
    };

    state.messages.push(message);
    localStorage.setItem('messages', JSON.stringify(state.messages));
    displayMessage(message);
    messageInput.value = '';

    // Envoyer le message via WebRTC
    if (state.connections[state.currentChatUser]?.dataChannel) {
        state.connections[state.currentChatUser].dataChannel.send(JSON.stringify({
            type: 'message',
            message: message
        }));
    }

    // Envoyer aussi via le serveur de signalisation comme fallback
    if (state.signalingSocket) {
        state.signalingSocket.send(JSON.stringify({
            type: 'message',
            message: message,
            receiverId: state.currentChatUser,
            senderId: config.user.id
        }));
    }
}

// Afficher les conversations
function renderConversations() {
    const conversationsList = document.getElementById('conversationsList');
    if (!conversationsList) return;

    conversationsList.innerHTML = '';

    // Trouver tous les utilisateurs avec qui nous avons échangé des messages
    const conversationUsers = [...new Set(
        state.messages
            .filter(m => m.senderId !== config.user.id)
            .map(m => m.senderId)
    )];

    if (conversationUsers.length === 0) {
        conversationsList.innerHTML = '<div class="text-center text-muted py-3">Aucune conversation</div>';
        return;
    }

    conversationUsers.forEach(userId => {
        const user = state.users.find(u => u.id === userId) || { id: userId, name: `Utilisateur ${userId.substr(0, 8)}` };

        const conversationElement = document.createElement('a');
        conversationElement.href = '#';
        conversationElement.className = 'list-group-item list-group-item-action d-flex align-items-center';
        conversationElement.innerHTML = `
            <div class="avatar bg-primary text-white rounded-circle d-inline-flex align-items-center justify-content-center me-3" style="width: 40px; height: 40px;">
                ${user.avatar || user.name.substr(0, 2).toUpperCase()}
            </div>
            <div class="flex-grow-1">
                <div class="fw-bold">${user.name}</div>
                <div class="text-muted small">Dernier message reçu...</div>
            </div>
        `;

        conversationElement.addEventListener('click', (e) => {
            e.preventDefault();
            startChat(user.id);
        });

        conversationsList.appendChild(conversationElement);
    });
}

// Formater une date en "il y a X temps"
function timeAgo(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const seconds = Math.floor((now - date) / 1000);

    let interval = Math.floor(seconds / 31536000);
    if (interval >= 1) {
        return `il y a ${interval} an${interval === 1 ? '' : 's'}`;
    }

    interval = Math.floor(seconds / 2592000);
    if (interval >= 1) {
        return `il y a ${interval} mois`;
    }

    interval = Math.floor(seconds / 86400);
    if (interval >= 1) {
        return `il y a ${interval} jour${interval === 1 ? '' : 's'}`;
    }

    interval = Math.floor(seconds / 3600);
    if (interval >= 1) {
        return `il y a ${interval} heure${interval === 1 ? '' : 's'}`;
    }

    interval = Math.floor(seconds / 60);
    if (interval >= 1) {
        return `il y a ${interval} minute${interval === 1 ? '' : 's'}`;
    }

    return `à l'instant`;
}

// Initialisation de l'application
init();
