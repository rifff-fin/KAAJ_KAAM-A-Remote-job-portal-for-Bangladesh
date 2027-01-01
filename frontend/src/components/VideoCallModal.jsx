// frontend/src/components/VideoCallModal.jsx
import React, { useEffect, useRef, useState } from 'react';
import { X, Mic, MicOff, Video, VideoOff, PhoneOff, Monitor, MonitorOff } from 'lucide-react';
import { socket } from '../socket';
import API from '../api';
import Toast from './Toast';
import { markActivity } from '../utils/activity';
import { getUser } from '../utils/auth';

export default function VideoCallModal({ 
  conversationId, 
  otherUser, 
  isIncoming = false,
  incomingOffer = null,
  onClose,
  callType = 'video' // 'video' or 'audio'
}) {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(callType === 'audio');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [callStatus, setCallStatus] = useState(isIncoming ? 'incoming' : 'calling');
  const [callDuration, setCallDuration] = useState(0);
  const [isMinimized, setIsMinimized] = useState(false);
  const [toast, setToast] = useState(null);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const callStartTimeRef = useRef(null);
  const durationIntervalRef = useRef(null);
  const incomingOfferRef = useRef(null);
  const ringtoneRef = useRef(null);
  const callTimeoutRef = useRef(null);
  const isCleaningUpRef = useRef(false);

  const user = (getUser() || {});

  // ICE servers configuration (using free STUN servers)
  const iceServers = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ]
  };

  useEffect(() => {

    // Store incoming offer if provided
    if (incomingOffer) {
      incomingOfferRef.current = incomingOffer;
    }

    // Create ringtone audio
    const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
    audio.loop = true;
    ringtoneRef.current = audio;

    // Play ringtone for incoming or outgoing calls with user interaction
    if (isIncoming || callStatus === 'calling') {
      // Delay to allow user interaction
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {});
      }
    }

    // Set call timeout - 30 seconds for outgoing, 60 seconds for incoming
    const timeoutDuration = isIncoming ? 60000 : 30000;
    callTimeoutRef.current = setTimeout(() => {
      if (callStatus !== 'connected') {
        handleCallTimeout();
      }
    }, timeoutDuration);

    // Socket listeners
    socket.on('call:accepted', handleCallAccepted);
    socket.on('call:rejected', handleCallRejected);
    socket.on('call:ended', handleCallEnded);
    socket.on('call:incoming', handleIncomingCall);
    socket.on('webrtc:offer', handleOffer);
    socket.on('webrtc:answer', handleAnswer);
    socket.on('webrtc:ice-candidate', handleIceCandidate);

    if (!isIncoming) {
      // Outgoing call - start immediately
      initializeCall();
    }

    return () => {
      if (callTimeoutRef.current) {
        clearTimeout(callTimeoutRef.current);
      }
      stopRingtone();
      cleanup();
      socket.off('call:accepted', handleCallAccepted);
      socket.off('call:rejected', handleCallRejected);
      socket.off('call:ended', handleCallEnded);
      socket.off('call:incoming', handleIncomingCall);
      socket.off('webrtc:offer', handleOffer);
      socket.off('webrtc:answer', handleAnswer);
      socket.off('webrtc:ice-candidate', handleIceCandidate);
    };
  }, []);

  const handleCallTimeout = async () => {
    stopRingtone();
    
    // Save missed call record
    try {
      await API.post(`/chat/conversations/${conversationId}/call-record`, {
        callType,
        duration: 0,
        status: isIncoming ? 'missed' : 'declined'
      });
    } catch (error) {
      console.error('Error saving call record:', error);
    }
    
    if (!isIncoming) {
      // Notify other user that call timed out
      socket.emit('call:end', { conversationId, to: otherUser._id });
    }
    
    cleanup();
    onClose();
  };

  const playRingtone = () => {
    if (ringtoneRef.current) {
      ringtoneRef.current.play().catch(() => {});
    }
  };

  const stopRingtone = () => {
    if (ringtoneRef.current) {
      ringtoneRef.current.pause();
      ringtoneRef.current.currentTime = 0;
    }
  };

  const initializeCall = async (isAnswering = false) => {
    try {
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: callType === 'video',
        audio: true
      });

      setLocalStream(stream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      // Create peer connection
      const peerConnection = new RTCPeerConnection(iceServers);
      peerConnectionRef.current = peerConnection;

      // Add local stream tracks
      stream.getTracks().forEach(track => {
        peerConnection.addTrack(track, stream);
      });

      // Handle ICE candidates
      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:ice-candidate', {
            conversationId,
            candidate: event.candidate,
            to: otherUser._id
          });
        }
      };

      // Handle remote stream
      peerConnection.ontrack = (event) => {
        setRemoteStream(event.streams[0]);
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
      };

      // Connection state change
      peerConnection.onconnectionstatechange = () => {
        if (peerConnection.connectionState === 'connected') {
          setCallStatus('connected');
          startCallTimer();
        } else if (peerConnection.connectionState === 'disconnected' || 
                   peerConnection.connectionState === 'failed') {
          endCall();
        }
      };

      if (isAnswering && incomingOfferRef.current) {
        // Answering incoming call
        await peerConnection.setRemoteDescription(new RTCSessionDescription(incomingOfferRef.current));
        
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);

        socket.emit('call:accept', {
          conversationId,
          to: otherUser._id,
          answer
        });
        
        setCallStatus('connecting');
      } else if (!isIncoming) {
        // Creating outgoing call
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);

        socket.emit('call:initiate', {
          conversationId,
          callType,
          offer,
          from: user.id,
          to: otherUser._id
        });
        
        setCallStatus('calling');
      }
    } catch (error) {
      console.error('Error initializing call:', error);
      setToast({ message: 'Could not access camera/microphone. Please check permissions.', type: 'error' });
      onClose();
    }
  };

  const handleIncomingCall = ({ offer }) => {
    incomingOfferRef.current = offer;
  };

  const acceptCall = async () => {
    stopRingtone();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    setCallStatus('connecting');
    await initializeCall(true);
  };

  const rejectCall = async () => {
    stopRingtone();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    
    // Save declined call record
    try {
      await API.post(`/chat/conversations/${conversationId}/call-record`, {
        callType,
        duration: 0,
        status: 'declined'
      });
    } catch (error) {
      console.error('Error saving call record:', error);
    }
    
    socket.emit('call:reject', { conversationId, to: otherUser._id });
    cleanup();
    onClose();
  };

  const handleCallAccepted = async ({ answer }) => {
    stopRingtone();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    setCallStatus('connecting');
    
    if (peerConnectionRef.current && answer) {
      try {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (error) {
        console.error('Error setting remote description:', error);
      }
    }
  };

  const handleCallRejected = async () => {
    stopRingtone();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    
    // Don't save record here - the other user already saved it
    cleanup();
    onClose();
  };

  const handleCallEnded = async () => {
    stopRingtone();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    
    // If call was connected, other user already saved the record
    // If not connected, save as missed/cancelled
    if (callStatus !== 'connected') {
      try {
        await API.post(`/chat/conversations/${conversationId}/call-record`, {
          callType,
          duration: 0,
          status: isIncoming ? 'missed' : 'failed'
        });
      } catch (error) {
        console.error('Error saving call record:', error);
      }
    }
    
    cleanup();
    onClose();
  };

  const handleOffer = async ({ offer }) => {
    if (peerConnectionRef.current) {
      try {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await peerConnectionRef.current.createAnswer();
        await peerConnectionRef.current.setLocalDescription(answer);

        socket.emit('webrtc:answer', {
          conversationId,
          answer,
          to: otherUser._id
        });
      } catch (error) {
        console.error('Error handling offer:', error);
      }
    }
  };

  const handleAnswer = async ({ answer }) => {
    if (peerConnectionRef.current) {
      try {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (error) {
        console.error('Error setting remote description from answer:', error);
      }
    }
  };

  const handleIceCandidate = async ({ candidate }) => {
    if (peerConnectionRef.current && candidate) {
      try {
        await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (error) {
        console.error('Error adding ICE candidate:', error);
      }
    }
  };

  const startCallTimer = () => {
    stopRingtone(); // Stop ringtone when call connects
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    callStartTimeRef.current = Date.now();
    durationIntervalRef.current = setInterval(() => {
      markActivity(); // being in a call is not being idle
      setCallDuration(Math.floor((Date.now() - callStartTimeRef.current) / 1000));
    }, 1000);
  };

  const toggleMute = () => {
    if (localStream) {
      localStream.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsMuted(!isMuted);
    }
  };

  const toggleVideo = () => {
    if (localStream) {
      localStream.getVideoTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsVideoOff(!isVideoOff);
    }
  };

  const toggleScreenShare = async () => {
    try {
      if (!isScreenSharing) {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = screenStream.getVideoTracks()[0];

        // Replace video track in peer connection
        const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack);
        }

        screenTrack.onended = () => {
          toggleScreenShare(); // Stop sharing when user stops from browser
        };

        setIsScreenSharing(true);
      } else {
        // Switch back to camera
        const videoTrack = localStream.getVideoTracks()[0];
        const sender = peerConnectionRef.current.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(videoTrack);
        }
        setIsScreenSharing(false);
      }
    } catch (error) {
      console.error('Error toggling screen share:', error);
    }
  };

  const endCall = async () => {
    if (isCleaningUpRef.current) {
      return;
    }
    
    isCleaningUpRef.current = true;
    stopRingtone();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    
    // Save call record
    try {
      const duration = callStatus === 'connected' ? callDuration : 0;
      const status = callStatus === 'connected' ? 'completed' : (isIncoming ? 'missed' : 'failed');
      
      await API.post(`/chat/conversations/${conversationId}/call-record`, {
        callType,
        duration,
        status
      });
    } catch (error) {
      console.error('Error saving call record:', error);
    }
    
    // Notify other user
    socket.emit('call:end', { conversationId, to: otherUser._id });
    
    cleanup();
    onClose();
  };

  const cleanup = () => {
    stopRingtone();
    
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
    }
    
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
    }
    
    if (localStream) {
      localStream.getTracks().forEach(track => {
        track.stop();
      });
      setLocalStream(null);
    }
    
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    
    setRemoteStream(null);
  };

  const formatDuration = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-[90] flex flex-col overflow-hidden bg-black">
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
      
      {/* Header - Messenger style */}
      {callStatus !== 'incoming' && (
        <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none">
          <div className="flex items-center justify-center pt-8">
            <div className="bg-black/40 backdrop-blur-md rounded-full px-6 py-3 pointer-events-auto">
              <div className="text-center">
                <h3 className="font-semibold text-white text-lg">{otherUser?.name}</h3>
                <p className="text-sm text-white/80 mt-0.5">
                  {callStatus === 'calling' && 'Ringing...'}
                  {callStatus === 'connecting' && 'Connecting...'}
                  {callStatus === 'connected' && formatDuration(callDuration)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Minimize/Close buttons */}
      {callStatus !== 'incoming' && (
        <div className="absolute top-6 right-6 z-20 flex gap-2">
          <button
            onClick={() => setIsMinimized(!isMinimized)}
            className="w-10 h-10 bg-black/40 backdrop-blur-md hover:bg-black/60 rounded-full flex items-center justify-center text-white transition-all"
            title={isMinimized ? 'Maximize' : 'Minimize'}
          >
            {isMinimized ? (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
              </svg>
            )}
          </button>
        </div>
      )}

      {/* Video Area */}
      <div className="flex-1 relative bg-gradient-to-br from-ink via-black to-ink">
        {/* Remote Video */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="w-full h-full object-contain"
        />

        {/* No remote stream placeholder */}
        {!remoteStream && callStatus !== 'incoming' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center animate-pulse">
              <div className="w-40 h-40 bg-gradient-to-br from-brand-400/25 to-brand-700/25 rounded-full flex items-center justify-center mb-6 mx-auto backdrop-blur-sm border-4 border-white/10">
                <span className="text-6xl font-bold text-white/90">
                  {otherUser?.name?.charAt(0).toUpperCase()}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Local Video (Picture-in-Picture) - Messenger style */}
        {callType === 'video' && callStatus !== 'incoming' && !isMinimized && (
          <div className="absolute top-24 right-6 w-36 h-48 bg-gray-900 rounded-2xl overflow-hidden shadow-2xl border-2 border-white/20 transition-all duration-300 hover:scale-105">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            {isVideoOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-gray-800 to-gray-900">
                <div className="w-16 h-16 bg-gradient-to-br from-brand-500 to-brand-700 rounded-full flex items-center justify-center shadow-lg">
                  <span className="text-2xl font-bold text-white">
                    {user.name?.charAt(0).toUpperCase()}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Audio-only mode - Messenger style */}
        {callType === 'audio' && callStatus !== 'incoming' && (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800">
            <div className="text-center">
              <div className="relative mb-8">
                <div className="w-48 h-48 bg-gradient-to-br from-white/20 to-white/5 rounded-full flex items-center justify-center mx-auto backdrop-blur-md border-4 border-white/20 shadow-2xl">
                  <span className="text-8xl font-bold text-white">
                    {otherUser?.name?.charAt(0).toUpperCase()}
                  </span>
                </div>
                {/* Animated rings */}
                {callStatus === 'connected' && (
                  <>
                    <div className="absolute inset-0 w-48 h-48 mx-auto rounded-full border-4 border-white/20 animate-ping"></div>
                    <div className="absolute inset-0 w-48 h-48 mx-auto rounded-full border-2 border-white/10 animate-pulse"></div>
                  </>
                )}
              </div>
              <h3 className="text-4xl font-bold text-white mb-3 drop-shadow-lg">{otherUser?.name}</h3>
              {callStatus === 'connected' && (
                <p className="text-2xl text-white/90 font-medium">{formatDuration(callDuration)}</p>
              )}
            </div>
          </div>
        )}

        {/* Incoming call UI - Messenger style */}
        {callStatus === 'incoming' && (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950">
            <div className="text-center px-4 max-w-md">
              {/* Animated avatar */}
              <div className="relative mb-10">
                <div className="w-48 h-48 bg-white/20 rounded-full flex items-center justify-center mx-auto backdrop-blur-md border-4 border-white/40 shadow-2xl">
                  <span className="text-8xl font-bold text-white">
                    {otherUser?.name?.charAt(0).toUpperCase()}
                  </span>
                </div>
                {/* Pulsing rings */}
                <div className="absolute inset-0 w-48 h-48 mx-auto rounded-full border-4 border-white/30 animate-ping"></div>
                <div className="absolute inset-0 w-56 h-56 mx-auto -m-4 rounded-full border-2 border-white/20 animate-pulse"></div>
              </div>
              
              <h3 className="text-4xl font-bold text-white mb-3 drop-shadow-lg">{otherUser?.name}</h3>
              <p className="text-xl text-white/90 mb-16 font-medium">
                Incoming {callType} call
              </p>
              
              {/* Call action buttons */}
              <div className="flex gap-8 justify-center items-center">
                <div className="text-center">
                  <button
                    onClick={rejectCall}
                    className="w-20 h-20 bg-accent-600 rounded-full flex items-center justify-center hover:bg-accent-700 transition-all shadow-2xl hover:scale-110 active:scale-95 mb-2"
                    title="Decline"
                  >
                    <PhoneOff size={32} className="text-white" />
                  </button>
                  <span className="text-sm text-white/80 font-medium">Decline</span>
                </div>
                
                <div className="text-center">
                  <button
                    onClick={acceptCall}
                    className="w-24 h-24 bg-emerald-500 rounded-full flex items-center justify-center hover:bg-emerald-600 transition-all shadow-2xl animate-bounce hover:animate-none hover:scale-110 active:scale-95 mb-2"
                    title="Accept"
                  >
                    {callType === 'video' ? (
                      <Video size={40} className="text-white" />
                    ) : (
                      <Mic size={40} className="text-white" />
                    )}
                  </button>
                  <span className="text-sm text-white/90 font-semibold">Accept</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Controls - Messenger style */}
      {(callStatus === 'connected' || callStatus === 'calling' || callStatus === 'connecting') && callStatus !== 'incoming' && (
        <div className="absolute bottom-0 left-0 right-0 pb-10">
          <div className="flex items-center justify-center gap-4">
            {/* Mute */}
            <div className="text-center">
              <button
                onClick={toggleMute}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ${
                  isMuted ? 'bg-accent-600 hover:bg-accent-700' : 'bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/30'
                }`}
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? (
                  <MicOff size={22} className="text-white" />
                ) : (
                  <Mic size={22} className="text-white" />
                )}
              </button>
            </div>

            {/* Video Toggle */}
            {callType === 'video' && (
              <div className="text-center">
                <button
                  onClick={toggleVideo}
                  className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ${
                    isVideoOff ? 'bg-accent-600 hover:bg-accent-700' : 'bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/30'
                  }`}
                  title={isVideoOff ? 'Turn on camera' : 'Turn off camera'}
                >
                  {isVideoOff ? (
                    <VideoOff size={22} className="text-white" />
                  ) : (
                    <Video size={22} className="text-white" />
                  )}
                </button>
              </div>
            )}

            {/* End Call */}
            <div className="text-center">
              <button
                onClick={endCall}
                className="w-16 h-16 bg-accent-600 rounded-full flex items-center justify-center hover:bg-accent-700 transition-all shadow-2xl hover:scale-110 active:scale-95"
                title="End call"
              >
                <PhoneOff size={28} className="text-white" />
              </button>
            </div>

            {/* Screen Share */}
            {callType === 'video' && callStatus === 'connected' && (
              <div className="text-center">
                <button
                  onClick={toggleScreenShare}
                  className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ${
                    isScreenSharing ? 'bg-brand-500 hover:bg-brand-600' : 'bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/30'
                  }`}
                  title={isScreenSharing ? 'Stop sharing' : 'Share screen'}
                >
                  {isScreenSharing ? (
                    <MonitorOff size={22} className="text-white" />
                  ) : (
                    <Monitor size={22} className="text-white" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}