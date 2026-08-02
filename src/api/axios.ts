import axios from 'axios';

const api = axios.create({
  baseURL: 'http://148.230.82.6:8777/demo',
  timeout: 50000,
});

export default api;
