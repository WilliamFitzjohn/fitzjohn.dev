import React, { Component } from "react";
import { BsLink45Deg } from 'react-icons/bs';
import './styles/Project.css'

class Project extends Component{
    constructor(props){
        super(props);
        this.name = props.name;
        this.tools = props.tools;
        this.desc = props.desc;
        this.img = props.img;
        this.link = props.link;
        this.onOpen = props.onOpen;
    }

    getImg(){
        if(this.img == null){
            return null;
        }else{
            return(<img alt={this.name} src={'/imgs/' + this.img}></img>);
        }
    }

    getTitle(){
        if(this.link == null){
            return <h3>{this.name}</h3>;
        }
        const external = this.onOpen == null;
        return(
            <h3>
                <a
                    href={this.link}
                    className="project-link"
                    {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
                    onClick={(event) => event.stopPropagation()}
                >
                    {this.name}
                    <BsLink45Deg className="project-link-icon" aria-hidden="true" />
                </a>
            </h3>
        );
    }

    render(){
        const interactive = this.onOpen != null;
        return(
            <div
                className={'project-container' + (interactive ? ' project-clickable' : '')}
                onClick={interactive ? this.onOpen : undefined}
                role={interactive ? 'button' : undefined}
                tabIndex={interactive ? 0 : undefined}
                onKeyDown={interactive ? (e) => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); this.onOpen(); } } : undefined}
            >
                {this.getImg()}
                <div>
                    <div className="project-header">
                        {this.getTitle()}
                    </div>
                    <p className="project-sub">{this.tools}</p>
                    <p className="project-desc">{this.desc}</p>
                </div>
            </div>
        );
    }

}

export default Project;