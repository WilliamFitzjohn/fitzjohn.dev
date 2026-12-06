import './styles/Tools.css';
import './styles/Common.css';
import { useEffect, useState } from 'react';
import { Container } from 'react-bootstrap';
import { BsBoxArrowInLeft, BsChevronLeft, BsChevronRight, BsLockFill } from 'react-icons/bs';
import WireguardQR from '../components/WireguardQR';
import WifiQR from '../components/WifiQR';
import JwtDecoder from '../components/JwtDecoder';
import DataFormatterDiff from '../components/DataFormatterDiff';
import RandomStringGenerator from '../components/RandomStringGenerator';
import FileHashTool from '../components/FileHashTool';
import WaveformTool from '../components/WaveformTool';

const tools = [
    {
        id: 'wifi',
        name: 'Wi-Fi QR Code',
        description: 'Design a Wi-Fi QR code for your network without exposing your credentials.',
        component: <WifiQR />
    },
    {
        id: 'wireguard',
        name: 'WireGuard QR Code',
        description: 'Convert a WireGuard .conf file into a QR code while keeping your config private.',
        component: <WireguardQR />
    },
    {
        id: 'jwt',
        name: 'JWT Decoder',
        description: 'Decode JWT headers and payloads locally without pasting tokens into a third-party site.',
        component: <JwtDecoder />
    },
    {
        id: 'formatter',
        name: 'JSON/YAML Format + Diff',
        description: 'Format, convert, and compare JSON or YAML documents entirely in your browser.',
        component: <DataFormatterDiff />
    },
    {
        id: 'random',
        name: 'Random String Gen',
        description: 'Generate cryptographically strong random strings for passwords, tokens, and one-time setup values.',
        component: <RandomStringGenerator />
    },
    {
        id: 'hash',
        name: 'SHA-256 Hash',
        description: 'Calculate a SHA-256 digest for a file so you can verify downloads or compare file integrity.',
        component: <FileHashTool />
    },
    {
        id: 'waveform',
        name: 'Waveform Viewer',
        description: 'Plot the full waveform of an audio or video file, then scrub and play it back, all locally in your browser.',
        component: <WaveformTool />
    }
];

function Tools() {
    const [activeTool, setActiveTool] = useState(tools[0].id);
    const selectedTool = tools.find((tool) => tool.id === activeTool) || tools[0];
    const [toolsOpen, setToolsOpen] = useState(true);

    useEffect(() => {
        const transitionEle = document.getElementsByClassName('page-transition');
        const openTimer = setTimeout(() => {
            for (let i = 0; i < transitionEle.length; i++) {
                transitionEle[i].classList.remove('transition-active');
            }
            const timingTimer = setTimeout(() => {
                const pt1 = document.getElementsByClassName('pt-1')[0];
                const pt3 = document.getElementsByClassName('pt-3')[0];
                if (!pt1 || !pt3) return;
                pt1.classList.remove('pt-1t');
                pt1.classList.add('pt-3t');
                pt3.classList.remove('pt-3t');
                pt3.classList.add('pt-1t');
            }, 500);

            return () => clearTimeout(timingTimer);
        }, 200);

        return () => clearTimeout(openTimer);
    }, []);

    function backClick(event){
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const transitionEle = document.getElementsByClassName('page-transition');
        for (let i = 0; i < transitionEle.length;i++){
          transitionEle[i].classList.add('transition-active');
        }
        setTimeout(() => {
            window.location.href = '/';
            let pt1 = document.getElementsByClassName('pt-1')[0];
            let pt3 = document.getElementsByClassName('pt-3')[0];
            if (!pt1 || !pt3) return;
            pt1.classList.remove('pt-3t');
            pt1.classList.add('pt-1t');
            pt3.classList.remove('pt-1t');
            pt3.classList.add('pt-3t');
        }, 500);
    }

    return (
        <Container className='body-container'>
            <section className='title-section'>
                <a href='/' onClick={backClick} className='clickable back-link' aria-label='Back to home'>
                    <BsBoxArrowInLeft/>
                    <p className='unselectable'>Back</p>
                </a>
                <h1>Tools</h1>
            </section>
            <section className='bg-section unselectable tools-bg' aria-hidden='true'>
                <span>Private</span>
                <span>Local</span>
                <span>Secure</span>
            </section>
            <section className='tools-info-block'>
                <h3><BsLockFill/>Privacy focused</h3>
                <p>These tools run entirely in your browser and keep your files, keys, passwords, network details, and generated output on your device.</p>
            </section>
            <section className={`tools-page${toolsOpen ? '' : ' tools-page-collapsed'}`}>
                {toolsOpen && (
                <div className='tools-tabs' role='tablist' aria-label='Privacy tools'>
                    {tools.map((tool) => (
                        <button
                            key={tool.id}
                            type='button'
                            className={tool.id === activeTool ? 'active' : ''}
                            onClick={() => setActiveTool(tool.id)}
                        >
                            {tool.name}
                        </button>
                    ))}
                </div>
                )}

                <div className='tool-panel'>
                    <div className='tool-panel-header'>
                        <div>
                            <h3>{selectedTool.name}</h3>
                            <p>{selectedTool.description}</p>
                        </div>
                        <button
                            type='button'
                            className='tools-toggle'
                            aria-expanded={toolsOpen}
                            onClick={() => setToolsOpen((open) => !open)}
                        >
                            {toolsOpen ? <BsChevronLeft aria-hidden='true' /> : <BsChevronRight aria-hidden='true' />}
                            {toolsOpen ? 'Hide tools' : 'Show tools'}
                        </button>
                    </div>
                    {selectedTool.component}
                </div>
            </section>
        </Container>
    );
}

export default Tools;
