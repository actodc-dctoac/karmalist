const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const publicDirectory = path.join(__dirname, 'public');
const usersDirectory = path.join(__dirname, 'users');
const usersFile = path.join(usersDirectory, 'users.json');
const postsDirectory = path.join(__dirname, 'posts');
const postsFile = path.join(postsDirectory, 'posts.json');
const commentsDirectory = path.join(__dirname, 'comments');
const commentsFile = path.join(commentsDirectory, 'comments.json');
const defaultPostIds = ['s1', 's2'];
const port = 3016;
const keyLength = 64;
const maxBodyLength = 4096;
const maxPostBodyLength = 8 * 1024 * 1024;
const sessionLifetimeSeconds = 7 * 24 * 60 * 60;
const sessionCookieName = 'karmalist_session';
const sessionCookieSecure = process.env.COOKIE_SECURE === 'true';
const dummySalt = 'karmalist-login-timing-salt';
const invalidCredentialsMessage = 'Invalid username or password';
const sessions = new Map();

class RequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, limit = maxBodyLength) {
  const contentType = req.headers['content-type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    req.resume();
    return Promise.reject(new RequestError(415, 'Content-Type must be application/json'));
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let bodyLength = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      bodyLength += chunk.length;
      if (bodyLength > limit) {
        tooLarge = true;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });

    req.on('end', () => {
      if (tooLarge) {
        reject(new RequestError(413, 'Request body is too large'));
        return;
      }

      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        if (error instanceof SyntaxError) {
          reject(new RequestError(400, 'Request body must be valid JSON'));
          return;
        }
        reject(error);
      }
    });

    req.on('error', reject);
  });
}

function getCredentials(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Request body must be a JSON object');
  }

  if (typeof body.username !== 'string' || typeof body.password !== 'string') {
    throw new RequestError(400, 'Username and password are required');
  }

  const username = body.username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    throw new RequestError(400, 'Username must be 3-32 letters, numbers, or underscores');
  }

  if (body.password.length < 8 || body.password.length > 128) {
    throw new RequestError(400, 'Password must be 8-128 characters');
  }

  return { username, password: body.password };
}

async function loadUsers() {
  const serializedUsers = await fs.promises.readFile(usersFile, 'utf8');
  const parsedUsers = JSON.parse(serializedUsers);
  if (!parsedUsers || typeof parsedUsers !== 'object' || Array.isArray(parsedUsers)) {
    throw new Error('User store must contain a JSON object');
  }
  return Object.assign(Object.create(null), parsedUsers);
}

async function saveUsers(users) {
  const temporaryFile = `${usersFile}.tmp`;
  await fs.promises.writeFile(temporaryFile, `${JSON.stringify(users, null, 2)}\n`, {
    mode: 0o600
  });
  await fs.promises.rename(temporaryFile, usersFile);
}

async function loadPosts() {
  const parsedPosts = JSON.parse(await fs.promises.readFile(postsFile, 'utf8'));
  if (!Array.isArray(parsedPosts)) {
    throw new Error('Post store must contain a JSON array');
  }
  return parsedPosts;
}

async function savePosts(posts) {
  const temporaryFile = `${postsFile}.tmp`;
  await fs.promises.writeFile(temporaryFile, `${JSON.stringify(posts)}\n`);
  await fs.promises.rename(temporaryFile, postsFile);
}

function getPostData(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Request body must be a JSON object');
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!title || title.length > 80) {
    throw new RequestError(400, 'Title must be 1-80 characters');
  }
  if (!description || description.length > 5000) {
    throw new RequestError(400, 'Description must be 1-5000 characters');
  }
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0) {
    throw new RequestError(400, 'Price must be 0 or more');
  }
  if (typeof body.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(body.image)) {
    throw new RequestError(400, 'Image must be a JPEG');
  }

  return { title, description, price: body.price, image: body.image };
}

let postQueue = Promise.resolve();

function addPost(author, data) {
  const operation = postQueue.then(async () => {
    const posts = await loadPosts();
    const post = {
      id: `post-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      ...data,
      author,
      createdAt: Date.now()
    };
    posts.unshift(post);
    await savePosts(posts);
    return post;
  });

  postQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

async function loadComments() {
  const parsedComments = JSON.parse(await fs.promises.readFile(commentsFile, 'utf8'));
  if (!Array.isArray(parsedComments)) {
    throw new Error('Comment store must contain a JSON array');
  }
  return parsedComments;
}

async function saveComments(comments) {
  const temporaryFile = `${commentsFile}.tmp`;
  await fs.promises.writeFile(temporaryFile, `${JSON.stringify(comments)}\n`);
  await fs.promises.rename(temporaryFile, commentsFile);
}

function getPostId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw new RequestError(400, 'Post id is invalid');
  }
  return value;
}

function getCommentData(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Request body must be a JSON object');
  }

  const postId = getPostId(body.postId);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 1000) {
    throw new RequestError(400, 'Comment must be 1-1000 characters');
  }

  return { postId, text };
}

let commentQueue = Promise.resolve();

function addComment(author, data) {
  const operation = commentQueue.then(async () => {
    if (!defaultPostIds.includes(data.postId)) {
      const posts = await loadPosts();
      if (!posts.some((post) => post.id === data.postId)) {
        throw new RequestError(404, 'Post not found');
      }
    }

    const comments = await loadComments();
    const comment = {
      id: `comment-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      postId: data.postId,
      author,
      text: data.text,
      createdAt: Date.now()
    };
    comments.push(comment);
    await saveComments(comments);
    return comment;
  });

  commentQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

async function hashPassword(password, salt) {
  return scrypt(password, salt, keyLength);
}

let signupQueue = Promise.resolve();

function createAccount(username, password) {
  const operation = signupQueue.then(async () => {
    const users = await loadUsers();
    if (Object.prototype.hasOwnProperty.call(users, username)) {
      throw new RequestError(409, 'Username is already taken');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(password, salt);
    users[username] = {
      salt,
      passwordHash: passwordHash.toString('hex')
    };
    await saveUsers(users);
  });

  signupQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

async function verifyLogin(username, password) {
  const users = await loadUsers();
  const user = users[username];

  if (!user) {
    await hashPassword(password, dummySalt);
    return false;
  }

  if (
    typeof user.salt !== 'string' ||
    typeof user.passwordHash !== 'string' ||
    !/^[a-f0-9]{32}$/.test(user.salt) ||
    !/^[a-f0-9]{128}$/.test(user.passwordHash)
  ) {
    throw new Error('User store contains an invalid password entry');
  }

  const expectedHash = Buffer.from(user.passwordHash, 'hex');
  const actualHash = await hashPassword(password, user.salt);
  return crypto.timingSafeEqual(expectedHash, actualHash);
}

function getSessionId(req) {
  const cookies = (req.headers.cookie || '').split(';');
  const sessionCookie = cookies
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${sessionCookieName}=`));

  if (!sessionCookie) {
    return null;
  }

  const sessionId = sessionCookie.slice(sessionCookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(sessionId) ? sessionId : null;
}

function getSession(req) {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    return null;
  }

  const session = sessions.get(sessionId);
  if (!session) {
    return null;
  }

  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }

  return session;
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [sessionId, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(sessionId);
    }
  }
}

function setSessionCookie(res, sessionId, maxAge) {
  const attributes = [
    `${sessionCookieName}=${sessionId}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAge}`
  ];
  if (sessionCookieSecure) {
    attributes.push('Secure');
  }
  res.setHeader('Set-Cookie', attributes.join('; '));
}

async function handleAuthRequest(req, res, pathname) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const credentials = getCredentials(await readJsonBody(req));
  if (pathname === '/api/signup') {
    await createAccount(credentials.username, credentials.password);
    sendJson(res, 201, { message: 'Account created' });
    return;
  }

  const validLogin = await verifyLogin(credentials.username, credentials.password);
  if (!validLogin) {
    throw new RequestError(401, invalidCredentialsMessage);
  }

  pruneExpiredSessions();
  const sessionId = crypto.randomBytes(32).toString('hex');
  sessions.set(sessionId, {
    username: credentials.username,
    expiresAt: Date.now() + sessionLifetimeSeconds * 1000
  });
  setSessionCookie(res, sessionId, sessionLifetimeSeconds);
  sendJson(res, 200, { message: 'Login successful' });
}

function handleSessionRequest(req, res, pathname) {
  if (pathname === '/api/session') {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    const session = getSession(req);
    sendJson(res, 200, session
      ? { authenticated: true, username: session.username }
      : { authenticated: false });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const sessionId = getSessionId(req);
  if (sessionId) {
    sessions.delete(sessionId);
  }
  setSessionCookie(res, '', 0);
  sendJson(res, 200, { message: 'Logged out' });
}

async function handlePostsRequest(req, res) {
  if (req.method === 'GET') {
    sendJson(res, 200, await loadPosts());
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const session = getSession(req);
  if (!session) {
    req.resume();
    throw new RequestError(401, 'Log in to create a post');
  }

  const data = getPostData(await readJsonBody(req, maxPostBodyLength));
  sendJson(res, 201, await addPost(session.username, data));
}

async function handleCommentsRequest(req, res) {
  if (req.method === 'GET') {
    const postId = getPostId(new URL(req.url, 'http://localhost').searchParams.get('post'));
    const comments = await loadComments();
    sendJson(res, 200, comments.filter((comment) => comment.postId === postId));
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const session = getSession(req);
  if (!session) {
    req.resume();
    throw new RequestError(401, 'Log in to comment');
  }

  const data = getCommentData(await readJsonBody(req, 8192));
  sendJson(res, 201, await addComment(session.username, data));
}

function getRequestPath(req) {
  try {
    return decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (error) {
    if (error instanceof URIError) {
      throw new RequestError(400, 'Request path is invalid');
    }
    throw error;
  }
}

function serveFile(req, res, requestPath) {
  const relativePath = requestPath === '/' ? 'home.html' : requestPath.replace(/^\/+/, '');
  const filePath = path.resolve(publicDirectory, relativePath);
  const resolvedRelativePath = path.relative(publicDirectory, filePath);

  if (resolvedRelativePath.startsWith('..') || path.isAbsolute(resolvedRelativePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 - File Not Found');
    return;
  }

  const contentTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
  };
  const contentType = contentTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 - File Not Found');
      return;
    }

    res.writeHead(200, { 'Content-Type': contentType });
    res.end(req.method === 'HEAD' ? undefined : content);
  });
}

const server = http.createServer((req, res) => {
  let requestPath;
  try {
    requestPath = getRequestPath(req);
  } catch (error) {
    if (error instanceof RequestError) {
      sendJson(res, error.statusCode, { error: error.message });
      return;
    }
    console.error('Unable to parse request path:', error);
    sendJson(res, 500, { error: 'Unable to process request' });
    return;
  }

  if (requestPath === '/api/signup' || requestPath === '/api/login') {
    handleAuthRequest(req, res, requestPath).catch((error) => {
      if (error instanceof RequestError) {
        sendJson(res, error.statusCode, { error: error.message });
        return;
      }
      console.error('Authentication request failed:', error);
      sendJson(res, 500, { error: 'Unable to process authentication request' });
    });
    return;
  }

  if (requestPath === '/api/session' || requestPath === '/api/logout') {
    handleSessionRequest(req, res, requestPath);
    return;
  }

  if (requestPath === '/api/posts') {
    handlePostsRequest(req, res).catch((error) => {
      if (error instanceof RequestError) {
        sendJson(res, error.statusCode, { error: error.message });
        return;
      }
      console.error('Posts request failed:', error);
      sendJson(res, 500, { error: 'Unable to process posts request' });
    });
    return;
  }

  if (requestPath === '/api/comments') {
    handleCommentsRequest(req, res).catch((error) => {
      if (error instanceof RequestError) {
        sendJson(res, error.statusCode, { error: error.message });
        return;
      }
      console.error('Comments request failed:', error);
      sendJson(res, 500, { error: 'Unable to process comments request' });
    });
    return;
  }

  if (requestPath.startsWith('/api/')) {
    sendJson(res, 404, { error: 'API route not found' });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  serveFile(req, res, requestPath);
});

async function startServer() {
  await fs.promises.mkdir(postsDirectory, { recursive: true });
  await fs.promises.writeFile(postsFile, '[]\n', { flag: 'wx' }).catch((writeError) => {
    if (writeError.code !== 'EEXIST') {
      throw writeError;
    }
  });

  await fs.promises.mkdir(commentsDirectory, { recursive: true });
  await fs.promises.writeFile(commentsFile, '[]\n', { flag: 'wx' }).catch((writeError) => {
    if (writeError.code !== 'EEXIST') {
      throw writeError;
    }
  });

  await fs.promises.mkdir(usersDirectory, { recursive: true });

  try {
    await fs.promises.access(usersFile);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    await fs.promises.writeFile(usersFile, '{}\n', { flag: 'wx', mode: 0o600 }).catch((writeError) => {
      if (writeError.code !== 'EEXIST') {
        throw writeError;
      }
    });
  }

  server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error('Unable to start server:', error);
  process.exitCode = 1;
});
 
