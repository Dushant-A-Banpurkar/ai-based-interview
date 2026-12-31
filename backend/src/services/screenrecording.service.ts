import fs from 'fs';
import path from 'path';
import {Server,Socket} from 'socket.io';


const activeStream=new Map<string,fs.WriteStream>();

