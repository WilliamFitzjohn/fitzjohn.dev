import './App.css';
import {Routes,Route} from "react-router-dom";
import Home from "./pages/Home";
import About from "./pages/About";
import Projects from "./pages/Projects";
import Tools from "./pages/Tools";
import Seo from './components/Seo';
import { pages } from './seo';
import { useEffect } from 'react';

function NotFound() {
  useEffect(() => {
    for (const element of document.getElementsByClassName('page-transition')) {
      element.classList.remove('transition-active');
    }
  }, []);
  return (
    <main className='container body-container'>
      <h1>Page not found</h1>
      <p>The page you requested does not exist.</p>
    </main>
  );
}

function App() {
  return (
    <div className="App">
      <Seo />
      <Routes>  
        <Route path='/home' element={<Home/>} />
        <Route path='/' element={<Home/>} />
        <Route path='/about' element={<About/>} />
        <Route path='/projects' element={<Projects/>} />
        <Route path='/tools' element={<Tools/>} />
        <Route path='*' element={<NotFound />} />
      </Routes>
      <nav className='site-navigation' aria-label='Site navigation'>
        {pages.map((page) => <a key={page.path} href={page.path}>{page.name}</a>)}
      </nav>
    </div>
  );
}

export default App;
