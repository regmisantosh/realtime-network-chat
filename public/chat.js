
window.onload = function() {
    var messages = [];
    var socket = io();  // Connect to the server without specifying URL
    var field = document.getElementById("field");
    var sendButton = document.getElementById("send");
    var content = document.getElementById("content");
    var name = document.getElementById("name");

    // Check for saved username
    const savedUsername = localStorage.getItem('chatUsername');
    if (savedUsername) {
        name.value = savedUsername;
    }

    // Message listener
    socket.on('message', function (data) {
        if(data.message) {
            messages.push(data);
            renderMessages();
        } else {
            console.log("There is a problem:", data);
        }
    });

    // Function to render messages with proper styling
    function renderMessages() {
        var html = '';
        for(var i=0; i<messages.length; i++) {
            const isCurrentUser = messages[i].username === name.value && messages[i].username !== 'Sanadmin';
            const messageClass = isCurrentUser ? 'message user-message' : 
                                (messages[i].username === 'Sanadmin' ? 'message server-message' : 'message other-message');
            
            html += `<div class="${messageClass}">`;
            if (messages[i].username !== 'Sanadmin') {
                html += `<div class="message-header">${messages[i].username || 'Unknown'}</div>`;
            }
            html += `<div class="message-text">${messages[i].message}</div>`;
            html += '</div>';
        }
        content.innerHTML = html;
        content.scrollTop = content.scrollHeight;
    }

    // Send message function
    function sendMessage() {
        if(name.value.trim() === "") {
            alert("Please type your name!");
            name.focus();
            return;
        }
        
        var text = field.value.trim();
        if(text !== "") {
            // Save username for future use
            localStorage.setItem('chatUsername', name.value);
            
            socket.emit('send', { message: text, username: name.value });
            field.value = '';
        }
        field.focus();
    }
    
    // Button to send message
    sendButton.onclick = sendMessage;
    
    // Enter key listener
    field.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            sendMessage();
            e.preventDefault();
        }
    });
    
    // Focus message field if username is already set
    if(name.value.trim() !== "") {
        field.focus();
    } else {
        name.focus();
    }
}