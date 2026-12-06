import './styles/Home.css'
import './styles/Common.css'
import { useEffect } from 'react';
import { Container } from 'react-bootstrap';
import { BsLinkedin,BsGithub } from 'react-icons/bs';

function Home() {
    useEffect(() => {
        // Run the opening transition only once on mount.
        const transitionEle = document.getElementsByClassName('page-transition');
        const openTimer = setTimeout(() => {
            for (let i = 0; i < transitionEle.length; i++) {
                transitionEle[i].classList.remove('transition-active');
            }
            const timingTimer = setTimeout(() => {
                const pt1 = document.getElementsByClassName('pt-1')[0];
                const pt3 = document.getElementsByClassName('pt-3')[0];
                if (!pt1 || !pt3) {
                    return;
                }
                pt1.classList.remove('pt-1t');
                pt1.classList.add('pt-3t');
                pt3.classList.remove('pt-3t');
                pt3.classList.add('pt-1t');
            }, 500);

            return () => clearTimeout(timingTimer);
        }, 200);

        return () => clearTimeout(openTimer);
    }, []);

    function onDivClick(event, route){
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const transitionEle = document.getElementsByClassName('page-transition');
        for (let i = 0; i < transitionEle.length;i++){
          transitionEle[i].classList.add('transition-active');
        }
        setTimeout(() => {
            window.location.href = `/${route.toLowerCase()}/`;
            //set timing to opposite direction
            let pt1 = document.getElementsByClassName('pt-1')[0];
            pt1.classList.remove('pt-3t');
            pt1.classList.add('pt-1t');
            let pt3 = document.getElementsByClassName('pt-3')[0];
            pt3.classList.remove('pt-1t');
            pt3.classList.add('pt-3t');
        }, 500);
    }


    return (
        <Container className='body-container'>
            <section className='title-section'> 
                <p>Hello I'm</p>
                <h1>William Fitzjohn</h1>
                <h3>Building bold tools, data apps, and digital experiences.</h3>
            </section>
            <nav className='router-section' aria-label='Explore'>
                <div className='router-section-div'>
                    <a href='/projects/' className='unselectable clickable route-btn' onClick={(event) => onDivClick(event, 'Projects')}>Projects</a>
                </div>
                <div className='router-section-div'>
                    <a href='/tools/' className='unselectable clickable route-btn' onClick={(event) => onDivClick(event, 'Tools')}>Tools</a>
                    <div></div>
                    <a href='https://www.github.com/WilliamFitzjohn' target='_blank' rel='noreferrer' aria-label='William Fitzjohn on GitHub'>
                        <div className='unselectable clickable link-icon'><BsGithub/></div>
                    </a>
                </div>
                <div className='router-section-div'>
                    <a href='/about/' className='unselectable clickable route-btn' onClick={(event) => onDivClick(event, 'About')}>About</a>
                    <div></div>
                    <a href='https://www.linkedin.com/in/WilliamFitzjohn' target='_blank' rel='noreferrer' aria-label='William Fitzjohn on LinkedIn'>
                        <div className='unselectable clickable link-icon'><BsLinkedin/></div>
                    </a>
                </div>
            </nav>
            <section className='bg-section unselectable' aria-hidden='true'>
                <span>Creator</span>
                <span>Engineer</span>
                <span>Developer</span>
            </section>
        </Container>
    );
}

export default Home;
